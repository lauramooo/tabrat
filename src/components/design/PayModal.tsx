import { useRef, useState } from 'react';
import { RealNamesOnly, useNickname } from '@/utils/nicknames';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { GestureHandlerRootView, Swipeable } from 'react-native-gesture-handler';
import { ActivityLog, type ActivityEntry } from '@/components/ActivityLog';
import { SendIcon, TrashIcon } from '@/components/FigmaIcons';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { useSplitStore } from '@/store/useSplitStore';
import type { PaymentMethod } from '@/types';
import { fmt, getCurrencySymbol, sanitizeNumberInput, type LedgerLine, type PersonReceipt, type Settlement, parseAmount } from '@/utils/calculator';
import { fmtMonthDay } from '@/utils/date';
import { mediumHaptic } from '@/utils/haptics';
import { togetherName } from '@/utils/households';
import { sameName, useMyName } from '@/utils/sortPeople';
import { Button } from './Button';
import { CenteredModal } from './CenteredModal';
import { SegmentedToggle } from './SegmentedToggle';
import { PayChips, PersonReceiptContent, personReceiptText, usePayTargets } from './Receipts';
import { captureView, ReceiptFrame, shareImage } from './ShareImageModal';
import { PopupScrollView } from './ModalGrabber';
import { Text } from './Text';
import { AppInput } from './AppInput';
import { PaidCard, SettleForm } from './WhoOwesWho';

type Tab = 'statement' | 'settle';
const TABS: { key: Tab; label: string }[] = [
  { key: 'statement', label: 'Statement' },
  { key: 'settle', label: 'Settle' },
];

/**
 * One person's sheet — opened by tapping their row anywhere a trip or home lists its rats. Two tabs:
 * Statement (every expense and payment, payments included, under their balance) and Settle (each
 * payment still to make, fully or partly). The statement is their receipt, and the button under it
 * shares exactly that as an image.
 * One canonical version, so every screen that settles up looks and behaves the same.
 */
export function PayModal({ person, index, people, payments, currency, ledger, receipt, title, subtitle, about, onOpenExpense, canEditPayment, onEditPayment, onRemovePayment, onClose, onConfirm, onForgive }: {
  person: string;
  /** Their place in the group's avatar-color order. */
  index: number;
  /** Everyone in the group, in avatar-color order. */
  people: string[];
  /** Each payment still to be made that they send or get. */
  payments: Settlement[];
  currency?: string;
  /** Their whole statement, adding up to what they owe overall (negative = they get money back). */
  ledger: LedgerLine[];
  /** Their receipt — the header and payments to make around the statement. */
  receipt: PersonReceipt;
  /** The trip or home's name, and its dates or month — the heading on the shared image. */
  title: string;
  subtitle?: string;
  /** The trip or home itself, for asking a payee how they like to be paid. */
  about?: { kind: 'trip' | 'home'; id: string; name: string };
  /** Tapping an expense line opens that expense (by record id). */
  onOpenExpense?: (id: string) => void;
  /** Whether a recorded payment (by id) may be changed here — tapping it then opens an editor. */
  canEditPayment?: (id: string) => boolean;
  onEditPayment?: (id: string, amount: number) => void;
  onRemovePayment?: (id: string) => void;
  onClose: () => void;
  onConfirm: (payment: Settlement, amount: number, method?: PaymentMethod) => void;
  /** The person owed letting a debt go (a write-off nobody is told about). */
  onForgive?: (payment: Settlement) => void;
}) {
  const [tab, setTab] = useState<Tab>('statement');
  const myName = useMyName();
  const [sharing, setSharing] = useState(false);
  const nick = useNickname();
  const receiptRef = useRef<View>(null);
  // The payment line being edited (amount field + delete / save under it), and its typed amount.
  const [editing, setEditing] = useState<{ id: string; amount: string } | null>(null);
  const editedAmount = parseAmount(editing?.amount ?? '');
  const sym = getCurrencySymbol(currency ?? 'USD');
  const openSwipe = useRef<Swipeable | null>(null);
  const handleSwipeOpen = (ref: Swipeable) => {
    if (openSwipe.current && openSwipe.current !== ref) openSwipe.current.close();
    openSwipe.current = ref;
  };
  // Payments already made, newest first.
  const paid = ledger.filter((l) => l.payment && !l.pending).reverse();
  // Who they send money to, for the copy / open chips under the receipt.
  const payTargets = usePayTargets(receipt.toSend.map((t) => ({ name: t.to, amount: t.amount, all: t.toAll })), (n) => people.indexOf(n));
  const activity = useSplitStore((st) => st.activity) ?? [];
  // The log under the receipt, as a bill's Split tab has: their payments, sent or received, and the nudges
  // about them — newest first. (The expenses themselves are already the receipt's lines.)
  const logEntries: ActivityEntry[] = (() => {
    const isMe = (n: string) => !!myName && sameName(n, myName);
    const colorIdx = (n: string) => Math.max(people.findIndex((p) => sameName(p, n)), 0);
    // "You" doing it; anyone else is their name. Names are bold.
    const subj = (n: string) => ({ t: isMe(n) ? 'You' : n, bold: true });
    const obj = (n: string) => ({ t: isMe(n) ? 'you' : n, bold: true });
    const out: (ActivityEntry & { at: number })[] = [];
    for (const l of ledger) {
      if (!l.payment || !l.paidTo) continue;
      out.push({
        key: `pay-${l.paymentId ?? l.at}`, who: { name: l.paidBy[0], index: colorIdx(l.paidBy[0]) },
        parts: l.method === 'forgiven'
          ? [subj(l.paidTo), { t: ' let ' }, obj(l.paidBy[0]), { t: ` off ${fmt(Math.abs(l.amount), currency)}` }]
          : [subj(l.paidBy[0]), { t: ' paid ' }, obj(l.paidTo), { t: ` ${fmt(Math.abs(l.amount), currency)}${l.method === 'cash' ? ' in cash' : l.method === 'other' ? ' outside the app' : ''}${l.pending ? ' · waiting to confirm' : ''}` }],
        date: fmtMonthDay(l.date), at: l.at,
      });
    }
    // Nudges are logged when sent, as "reminded:<group>:<from>→<to>:<day>".
    const prefix = about ? `reminded:${about.id}:` : null;
    for (const a of activity) {
      const m = prefix && a.id.startsWith(prefix) ? a.id.slice(prefix.length).match(/^(.*)→(.*):[^:]*$/) : null;
      if (!m || !(sameName(m[1], person) || sameName(m[2], person))) continue;
      const me = myName ?? m[2];
      out.push({ key: a.id, who: { name: me, index: colorIdx(me) }, parts: [subj(me), { t: ' nudged ' }, obj(m[1])], date: fmtMonthDay(new Date(a.at)), at: a.at });
    }
    return out.sort((x, y) => y.at - x.at).map(({ at: _at, ...e }) => e);
  })();
  // The height under the tabs.
  const { height: windowH } = useWindowDimensions();
  const bodyH = Math.min(440, Math.round(windowH * 0.55));

  // Snapshots the receipt already on screen; falls back to text if the image can't be made.
  const share = async () => {
    mediumHaptic();
    setSharing(true);
    // Close any payment editor first, so it isn't in the picture.
    setEditing(null);
    // Two frames: the real names (and the closed editor) have to be drawn before the snapshot.
    for (let i = 0; i < 2; i++) await new Promise((r) => requestAnimationFrame(() => r(null)));
    let uri: string | null = null;
    try {
      if (receiptRef.current) uri = await captureView(receiptRef.current);
    } catch (e) {
      console.log('[PayModal] captureRef failed:', e);
    }
    try {
      await shareImage(uri, `${person}-receipt.png`, personReceiptText(person, receipt, ledger, currency, title, subtitle));
    } finally {
      setSharing(false);
    }
  };

  return (
    <CenteredModal visible onClose={onClose} title={<Text style={s.title} numberOfLines={1}>{togetherName(receipt.members ?? [person], nick)}</Text>}>
      <SegmentedToggle options={TABS} value={tab} onChange={setTab} />

      {/* One height for both tabs, so switching never moves the pop-up. */}
      <View style={{ height: bodyH, flexShrink: 1 }}>
        {tab === 'statement' && (
          <View style={s.statement}>
            <PopupScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: 8 }}>
              <View ref={receiptRef} collapsable={false} style={{ backgroundColor: C.bg }}>
                {/* While it's being snapshotted to send, the receipt shows real names, never your nicknames. */}
                <RealNamesOnly on={sharing}>
                <ReceiptFrame fluid>
                  <PersonReceiptContent
                    person={person} index={index} people={people} receipt={receipt} ledger={ledger} currency={currency} title={title} subtitle={subtitle}
                    canPressLine={(l) => !!(l.id && onOpenExpense) || (!!l.paymentId && !!canEditPayment?.(l.paymentId))}
                    onPressLine={(l) => {
                      if (l.id && onOpenExpense) onOpenExpense(l.id);
                      else setEditing((e) => (e?.id === l.paymentId ? null : { id: l.paymentId!, amount: Math.abs(l.amount).toFixed(2) }));
                    }}
                    below={(l) => !!editing && editing.id === l.paymentId && (
                      <View style={s.editRow}>
                        <AppInput
                          leading={<Text style={s.partialSign}>{sym}</Text>} style={s.partialRow}
                          value={editing.amount}
                          onChangeText={(v) => setEditing({ ...editing, amount: sanitizeNumberInput(v) })}
                          keyboardType="decimal-pad"
                          autoFocus
                        />
                        <Button variant="destructive" size="small" label="Delete"
                          icon={<TrashIcon color={C.text} size={13} />}
                          onPress={() => { onRemovePayment?.(editing.id); setEditing(null); }} />
                        <Button variant="primary" size="small" label="Save" disabled={!(editedAmount > 0)}
                          onPress={() => { onEditPayment?.(editing.id, editedAmount); setEditing(null); }} />
                      </View>
                    )}
                  />
                </ReceiptFrame>
                </RealNamesOnly>
              </View>
              {/* Under the receipt, not on it (so not in the shared image): copy where to pay, open the app, or ask for it. */}
              <PayChips targets={payTargets} currency={currency} about={about} />
              <ActivityLog entries={logEntries} />
            </PopupScrollView>
            <Button variant="primary" size="small" label="Share receipt" icon={<SendIcon color={C.text} size={13} />}
              onPress={share} disabled={sharing} style={{ alignSelf: 'flex-end' }} />
          </View>
        )}

        {tab === 'settle' && (
          // Its own gesture root: on Android, swipes inside a Modal need one.
          <GestureHandlerRootView style={{ flex: 1 }}>
            <PopupScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 16, paddingTop: 4 }}>
              {payments.map((p) => (
                <SettleForm key={`${p.from}→${p.to}`} debt={p} people={people} myName={myName} currency={currency}
                  onSettle={(amount, method) => onConfirm(p, amount, method)}
                  onForgive={onForgive && (() => onForgive(p))} />
              ))}

              {/* Nothing left to pay: just what's already been paid, newest first. */}
              {payments.length === 0 && (
                <View style={{ gap: 8 }}>
                  <Text style={s.settled}>{myName && sameName(person, myName) ? 'You are' : `${togetherName(receipt.members ?? [person], nick)} ${receipt.members ? 'are' : 'is'}`} all settled</Text>
                  {paid.length > 0 && <Text style={s.paidLabel}>Already settled</Text>}
                  {paid.map((l) => (
                    <PaidCard key={l.paymentId} people={people} myName={myName} currency={currency}
                      payment={{ id: l.paymentId!, from: l.paidBy[0], to: l.paidTo!, amount: Math.abs(l.amount), date: l.date, method: l.method }}
                      onUndo={onRemovePayment && canEditPayment?.(l.paymentId!) ? () => { mediumHaptic(); onRemovePayment(l.paymentId!); } : undefined}
                      onSwipeOpen={handleSwipeOpen} />
                  ))}
                </View>
              )}
            </PopupScrollView>
          </GestureHandlerRootView>
        )}
      </View>
    </CenteredModal>
  );
}

const s = StyleSheet.create({
  statement: { flex: 1, gap: 8 },
  title: { flexShrink: 1, ...Type.h3, color: C.text },
  settled: { ...Type.note, color: C.textDim, marginBottom: 8 },
  paidLabel: { ...Type.caption, color: C.textDim },
  editRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingBottom: 8 },
  partialRow: { flex: 1, gap: 8, paddingHorizontal: 12 },
  partialSign: { ...Type.buttonLg, color: C.textSub },
});
