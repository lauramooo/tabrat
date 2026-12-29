import { useRef, useState, type ComponentProps } from 'react';
import { useNickname } from '@/utils/nicknames';
import { useSwipeGuard } from '@/utils/useSwipeGuard';
import { StyleSheet, View } from 'react-native';
import { Swipeable } from 'react-native-gesture-handler';

import { ActionPill } from '@/components/ActionPill';
import { PressBtn } from '@/components/PressBtn';
import { ReopenIcon, SendIcon } from '@/components/FigmaIcons';
import { CheckMark, Chevron } from './CircleButtons';
import { AVATAR_PALETTE, C } from '@/constants/colors';
import { InputMetrics, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import type { PaymentMethod, SettlePayment } from '@/types';
import { fmt, getCurrencySymbol, sanitizeNumberInput, type Settlement, parseAmount } from '@/utils/calculator';
import { fmtMonthDay } from '@/utils/date';
import { selectionHaptic } from '@/utils/haptics';
import { sameName } from '@/utils/sortPeople';
import { canUndoPayment, pendingPayments } from '@/utils/useSettleUp';
import { Button } from './Button';
import { Card } from './Card';
import { CenteredModal } from './CenteredModal';
import { DebtBubbles } from './DebtBubbles';
import { EmptyHint } from './EmptyHint';
import { PendingPaymentRows } from './PendingPaymentRows';
import { SettleReceiptContent, settleReceiptText } from './Receipts';
import { ShareImageModal } from './ShareImageModal';
import { SegmentedToggle } from './SegmentedToggle';
import { Text } from './Text';
import { AppInput } from './AppInput';

/**
 * A trip or home dashboard's WHO OWES WHO section, with a plane icon to share it as a receipt image:
 * one card per debt still open (tap to settle all or
 * part of it, swipe to settle all of it), payments waiting to be confirmed above them, and under
 * "Show settled" (collapsed until tapped) a muted card for each payment made. Those do nothing when tapped; swiping one takes
 * it back, for whoever is allowed to.
 */
export function WhoOwesWho({ heading, title, subtitle, people, myName, currency, settlement, payments, scopePerson, onPay, onConfirm, onRemove }: {
  /** Draws a section heading the way this screen draws its RUNNING TOTALS one. */
  heading: (text: string) => React.ReactNode;
  /** The trip or home's name, and its dates or month — the heading on the shared image. */
  title: string;
  subtitle?: string;
  /** Everyone in the trip or home, in avatar-color order. */
  people: string[];
  myName: string;
  currency?: string;
  /** The debts still open, after recorded payments. */
  settlement: Settlement[];
  payments: SettlePayment[];
  /** '' = all rats; otherwise only this person's debts and payments. */
  scopePerson: string;
  onPay: (debt: Settlement, amount: number) => void;
  onConfirm: (paymentId: string) => void;
  onRemove: (paymentId: string) => void;
}) {
  const [settling, setSettling] = useState<Settlement | null>(null);
  const [sharing, setSharing] = useState(false);
  const [showPaid, setShowPaid] = useState(false);
  const openSwipe = useRef<Swipeable | null>(null);
  const inScope = (t: { from: string; to: string }) => !scopePerson || t.from === scopePerson || t.to === scopePerson;
  const open = settlement.filter(inScope);
  const pending = pendingPayments(payments).filter(inScope);
  // Every payment made, newest first; the ones still waiting to be confirmed are listed up top.
  const history = payments.filter(inScope).sort((a, b) => b.date.localeCompare(a.date));
  const paid = history.filter((p) => p.confirmed !== false);

  const handleSwipeOpen = (ref: Swipeable) => {
    if (openSwipe.current && openSwipe.current !== ref) openSwipe.current.close();
    openSwipe.current = ref;
  };

  return (
    <View style={s.list}>
      <View style={s.header}>
        {heading('WHO OWES WHO')}
        <PressBtn onPress={() => { selectionHaptic(); setSharing(true); }} hitSlop={10} activeOpacity={0.6} noShadow
          accessibilityLabel="Share who owes who">
          <SendIcon color={C.text} size={18} />
        </PressBtn>
      </View>
      <PendingPaymentRows payments={pending} people={people} myName={myName} currency={currency}
        onConfirm={onConfirm} onReject={onRemove} />
      {open.map((debt) => (
        <DebtCard key={`${debt.from}→${debt.to}`} debt={debt} people={people} myName={myName} currency={currency}
          onPress={() => { selectionHaptic(); setSettling(debt); }}
          onSettle={() => { selectionHaptic(); onPay(debt, debt.amount); }}
          onSwipeOpen={handleSwipeOpen} />
      ))}
      {open.length === 0 && pending.length === 0 && <EmptyHint text="All settled up" />}

      {paid.length > 0 && (
        <>
          <PressBtn style={s.paidToggle} onPress={() => { selectionHaptic(); setShowPaid((v) => !v); }}
            hitSlop={10} activeOpacity={0.6} noShadow accessibilityState={{ expanded: showPaid }}>
            {({ pressed }: { pressed: boolean }) => (
              <>
                <Text style={s.paidToggleText}>{showPaid ? 'Hide settled' : 'Show settled'}</Text>
                <Chevron open={showPaid} pressed={pressed} color={C.textDim} size="small" />
              </>
            )}
          </PressBtn>
          {showPaid && paid.map((p) => (
            <PaidCard key={p.id} payment={p} people={people} myName={myName} currency={currency}
              onUndo={canUndoPayment(p, myName) ? () => { selectionHaptic(); onRemove(p.id); } : undefined}
              onSwipeOpen={handleSwipeOpen} />
          ))}
        </>
      )}

      {sharing && (
        <ShareImageModal
          fileName="who-owes-who.png"
          title="Share who owes who"
          onClose={() => setSharing(false)}
          variants={[{
            key: 'settle',
            label: 'Who owes who',
            content: <SettleReceiptContent settlements={open} payments={history} currency={currency} title={title} subtitle={subtitle} />,
            text: settleReceiptText(open, history, currency, title, subtitle),
          }]}
        />
      )}

      {settling && (
        <SettleModal debt={settling} people={people} myName={myName} currency={currency}
          onClose={() => setSettling(null)}
          onSettle={(amount) => { onPay(settling, amount); setSettling(null); }} />
      )}
    </View>
  );
}

type Who = { people: string[]; myName: string; currency?: string };

/** " · in cash" — how a recorded payment was made, after its date. */
export const methodNote = (m?: PaymentMethod) => (m === 'cash' ? ' · in cash' : m === 'other' ? ' · outside the app' : m === 'forgiven' ? ' · let go' : '');

/** "Lei owes Mom", "You owe Mom", "Lei owes you" — and "Lei settled with Mom". */
function sentence({ from, to }: { from: string; to: string }, myName: string, verb: 'owes' | 'settled', nick: (n: string) => string) {
  const isMe = (name: string) => !!myName && sameName(name, myName);
  const plain = { owes: 'owe', settled: 'settled' }[verb];
  return `${isMe(from) ? `You ${plain}` : `${nick(from)} ${verb}`}${verb === 'settled' ? ' with' : ''} ${isMe(to) ? 'you' : nick(to)}`;
}

function DebtCard({ debt, people, myName, currency, onPress, onSettle, onSwipeOpen }: Who & {
  debt: Settlement; onPress: () => void; onSettle: () => void; onSwipeOpen: (ref: Swipeable) => void;
}) {
  const nick = useNickname();
  const swipeRef = useRef<Swipeable>(null);
  const { swipeProps, guard } = useSwipeGuard(swipeRef, () => { if (swipeRef.current) onSwipeOpen(swipeRef.current); });
  return (
    <Swipeable ref={swipeRef} overshootRight={false} friction={2} rightThreshold={40}
      {...swipeProps}
      renderRightActions={(progress) => (
        <ActionPill progress={progress} iconNode={(c) => <CheckMark selected={false} color={c} />} label="Settle" color={C.billBg}
          onPress={() => { swipeRef.current?.close(); onSettle(); }} />
      )}>
      <Card onPress={guard(onPress)} pressBorderColor={AVATAR_PALETTE[Math.max(people.indexOf(debt.from), 0) % AVATAR_PALETTE.length].bg}>
        <DebtBubbles from={debt.from} to={debt.to} people={people} />
        <Text style={s.title} numberOfLines={2}>{sentence(debt, myName, 'owes', nick)}</Text>
        <Text style={s.amount}>{fmt(debt.amount, currency)}</Text>
      </Card>
    </Swipeable>
  );
}

export function PaidCard({ payment, people, myName, currency, onUndo, onSwipeOpen }: Who & {
  payment: SettlePayment; onUndo?: () => void; onSwipeOpen?: (ref: Swipeable) => void;
}) {
  const nick = useNickname();
  const swipeRef = useRef<Swipeable>(null);
  const card = (
    <Card style={s.paidCard}>
      <DebtBubbles from={payment.from} to={payment.to} people={people} />
      <View style={s.paidText}>
        <Text style={s.paidTitle} numberOfLines={2}>{sentence(payment, myName, 'settled', nick)}</Text>
        <Text style={s.date}>{fmtMonthDay(payment.date)}{methodNote(payment.method)}</Text>
      </View>
      <View style={s.paidAmountRow}>
        <CheckMark selected={false} color={C.success} />
        <Text style={s.paidAmount}>{fmt(payment.amount, currency)}</Text>
      </View>
    </Card>
  );
  if (!onUndo) return card;
  return (
    <Swipeable ref={swipeRef} overshootRight={false} friction={2} rightThreshold={40}
      onSwipeableOpen={() => { if (swipeRef.current) onSwipeOpen?.(swipeRef.current); }}
      renderRightActions={(progress) => (
        <ActionPill progress={progress} iconNode={(c) => <ReopenIcon color={c} size={15} />} label="Reopen" color={C.homeBg}
          onPress={() => { swipeRef.current?.close(); onUndo(); }} />
      )}>
      {card}
    </Swipeable>
  );
}

// Settle one debt, from the dashboard's pop-up.
function SettleModal({ onClose, ...form }: ComponentProps<typeof SettleForm> & { onClose: () => void }) {
  return (
    <CenteredModal visible onClose={onClose} title={<Text style={s.modalTitle}>Settle</Text>}>
      <SettleForm {...form} />
    </CenteredModal>
  );
}

/** How a payment was made, for the settle form's switch: through a pay app (unset), cash, or another way. */
const METHODS: { key: 'app' | 'cash' | 'other'; label: string }[] = [
  { key: 'app', label: 'Pay app' },
  { key: 'cash', label: 'Cash' },
  { key: 'other', label: 'Other way' },
];

/**
 * One debt to settle: who and how much, then a field showing what's due (type less to settle part of it, or
 * more — the difference then turns around) beside the button, and how it was paid. Money changes hands outside
 * the app — this only records it. The person owed can also let it go: it clears the debt, and nobody is told.
 * Shared by the Settle pop-up and the Settle tab of a rat's sheet, so the two look the same.
 */
export function SettleForm({ debt, people, myName, currency, onSettle, onForgive, noMethod }: Who & {
  debt: Settlement;
  /** Without "how it was paid" (Home's balance sheet): recorded as paid by app. */
  noMethod?: boolean;
  onSettle: (amount: number, method?: PaymentMethod) => void;
  /** Offered only to the person owed: clears the debt as a write-off. */
  onForgive?: () => void;
}) {
  const nick = useNickname();
  const [text, setText] = useState('');
  const [method, setMethod] = useState<'app' | 'cash' | 'other'>('app');
  const [forgiving, setForgiving] = useState(false);
  const typed = parseAmount(text);
  const amount = typed > 0 ? typed : debt.amount;
  const partial = amount < debt.amount - 0.005;
  const over = amount - debt.amount;
  const isMe = (name: string) => !!myName && sameName(name, myName);
  const canForgive = !!onForgive && isMe(debt.to);
  return (
    <View style={s.form}>
      <View style={s.summary}>
        <DebtBubbles from={debt.from} to={debt.to} people={people} size={28} />
        <Text style={s.title} numberOfLines={2}>{sentence(debt, myName, 'owes', nick)}</Text>
        <Text style={s.amount}>{fmt(debt.amount, currency)}</Text>
      </View>
      {forgiving ? (
        <>
          <Text style={s.note}>Let {isMe(debt.from) ? 'yourself' : nick(debt.from)} off {fmt(debt.amount, currency)}? It clears the debt here, and nobody is told.</Text>
          <View style={[s.actions, { justifyContent: 'flex-end' }]}>
            <Button variant="secondary" size="small" label="Cancel" onPress={() => setForgiving(false)} />
            <Button variant="primary" size="small" label="Let it go" onPress={() => { setForgiving(false); onForgive?.(); }} />
          </View>
        </>
      ) : (
        <>
          {!noMethod && <SegmentedToggle compact options={METHODS} value={method} onChange={setMethod} />}
          <View style={s.actions}>
            <AppInput
              leading={<Text style={s.sign}>{getCurrencySymbol(currency ?? 'USD')}</Text>} style={s.input}
              value={text}
              onChangeText={(v) => setText(sanitizeNumberInput(v))}
              keyboardType="decimal-pad"
              placeholder={debt.amount.toFixed(2)}
            />
            <Button variant="primary" size="small" label={partial ? 'Settle partial' : 'Mark settled'}
              icon={<CheckMark selected={false} color={C.text} />}
              onPress={() => { setText(''); onSettle(amount, method === 'app' ? undefined : method); }} />
          </View>
          {/* Paying more than owed isn't refused or lost: the extra is owed back the other way. */}
          {over > 0.005 && (
            <Text style={s.note}>{fmt(over, currency)} more than owed, so {isMe(debt.to) ? 'you' : nick(debt.to)} will owe {isMe(debt.from) ? 'you' : nick(debt.from)} {fmt(over, currency)}.</Text>
          )}
          {canForgive && (
            <Button variant="secondary" size="small" label="Let it go" style={s.forgive}
              onPress={() => { selectionHaptic(); setForgiving(true); }} />
          )}
        </>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  list: { gap: Spacing.sm },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 2 },
  title: { flex: 1, ...Type.pillLabel, color: C.text },
  amount: { ...Type.cardTitle, color: C.text },
  paidToggle: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: Spacing.xs, marginTop: Spacing.sm, marginBottom: 2 },
  paidToggleText: { ...Type.caption, color: C.textDim },
  paidCard: { opacity: 0.5 },
  paidText: { flex: 1, gap: 2 },
  paidTitle: { ...Type.pillLabel, color: C.textDim },
  date: { ...Type.caption, color: C.textDim },
  paidAmountRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  paidAmount: { ...Type.cardTitle, color: C.textSub, textDecorationLine: 'line-through' },
  modalTitle: { ...Type.h3, color: C.text },
  form: { gap: Spacing.sm },
  summary: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  actions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  input: { flex: 1, gap: Spacing.sm, height: 36, paddingHorizontal: Spacing.md, ...Type.note },
  sign: { ...Type.pillLabel, color: C.textSub },
  note: { ...Type.caption, color: C.textSub },
  forgive: { alignSelf: 'flex-start' },
});
