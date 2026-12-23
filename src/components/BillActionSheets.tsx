import { cloneElement, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { BellIcon, CheckCircleIcon, ReopenIcon, SaveIcon, SendIcon } from '@/components/FigmaIcons';
import { AppInput, BottomSheet, Button, CheckMark, Chevron, CopiedToastHost, FieldLabel, FooterBar, ModalButtons, useShowToast } from '@/components/design';
import { PressBtn } from '@/components/PressBtn';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { canRemind, sendReminders } from '@/lib/reminders';
import { fmt, sanitizeNumberInput } from '@/utils/calculator';
import { errorMessage } from '@/utils/errors';
import { lightHaptic, mediumHaptic, selectionHaptic, successHaptic } from '@/utils/haptics';
import { useMyName } from '@/utils/sortPeople';
import type { MyDebt } from '@/utils/useMyDebts';

/** One line of a sheet's details: the rat, who owes whom ("Lei owes Laura"), and how much. `note` is a second line, only when there's something to warn of. */
export type SheetRow = { key: string; name: string; index: number; sub: string; amount: number; note?: string; /** Settled, but not by anyone here to take back. */ locked?: boolean };

/** A line's own action: does it at once and hands back what undoes it. */
type RowAct = (key: string, amount: number) => () => void;

const cents = (n: number) => Math.round(n * 100) / 100;

/** A sheet's line: the rat, who owes whom, then whatever sits at the right. */
function RowLine({ r, muted, children }: { r: SheetRow; muted?: boolean; children?: React.ReactNode }) {
  return (
    <View style={s.row}>
      <Avatar name={r.name} index={r.index} size={36} />
      <View style={{ flex: 1 }}>
        <Text style={[s.name, muted && s.mutedText]} numberOfLines={1}>{r.sub}</Text>
        {!!r.note && <Text style={s.sub} numberOfLines={1}>{r.note}</Text>}
      </View>
      {children}
    </View>
  );
}

function PlainRows({ rows }: { rows: SheetRow[] }) {
  return (
    <View style={s.rows}>
      {rows.map((r) => <RowLine key={r.key} r={r}><Text style={s.amount}>{fmt(r.amount)}</Text></RowLine>)}
    </View>
  );
}

const cloneSpaced = (el: React.ReactElement<{ spaced?: boolean }>, spaced: boolean) => cloneElement(el, { spaced });

/** A heading that folds its lines away, like a group's settled payments. */
function SheetSection({ label, open, onToggle, spaced, children }: { label: string; open: boolean; onToggle: () => void; /** The second section: set off from the first by a full step. */ spaced?: boolean; children: React.ReactNode }) {
  return (
    <View style={[s.section, spaced && { marginTop: Spacing.md }]}>
      <PressBtn style={s.sectionToggle} onPress={() => { selectionHaptic(); onToggle(); }} hitSlop={10} activeOpacity={0.6} noShadow accessibilityState={{ expanded: open }}>
        {({ pressed }: { pressed: boolean }) => (
          <>
            <FieldLabel style={{ marginBottom: 0 }}>{label}</FieldLabel>
            <Chevron open={open} pressed={pressed} color={C.textDim} size="small" />
          </>
        )}
      </PressBtn>
      {open && children}
    </View>
  );
}

/**
 * Nudge: who'll be reminded about this bill and how much each owes. A rat who isn't on Tab Rat yet is
 * listed with a note, since there's nowhere in the app to send theirs.
 */
/**
 * A bill's or a group's footer, the same on both: the big settle button, then nudge, share and save. The big button
 * says what tapping it can do — Settle while no one has paid, Settle/reopen once some have and some haven't, Reopen
 * once everyone has — and opens the settle sheet, which lists both sides. Save only reassures (everything is
 * already saved as it's made): a haptic and a "Saved" chip.
 */
export function SettleFooter(props: SettleFooterProps) {
  // Its own chip host, so Save's "Saved" shows on every page the footer is on.
  return <CopiedToastHost><SettleFooterBar {...props} /></CopiedToastHost>;
}

type SettleFooterProps = {
  /** How many still owe, and how many have paid. */
  owing: number;
  settled: number;
  onSettle: () => void;
  nudgeDisabled: boolean;
  onNudge: () => void;
  shareDisabled?: boolean;
  onShare: () => void;
};

function SettleFooterBar({ owing, settled, onSettle, nudgeDisabled, onNudge, shareDisabled, onShare }: SettleFooterProps) {
  const showToast = useShowToast();
  const allSettled = owing === 0 && settled > 0;
  const label = allSettled ? 'Reopen' : owing > 0 && settled > 0 ? 'Settle/reopen' : 'Settle';
  return (
    <FooterBar row>
      <Button variant={allSettled ? 'secondary' : 'primary'} size="big" label={label}
        icon={allSettled ? <ReopenIcon color={C.text} /> : <CheckCircleIcon color={C.text} />}
        disabled={owing === 0 && settled === 0} onPress={() => { mediumHaptic(); onSettle(); }} style={{ flex: 1 }} />
      <Button variant="secondary" size="big" label="" icon={<BellIcon color={C.text} />} disabled={nudgeDisabled} onPress={() => { mediumHaptic(); onNudge(); }} />
      <Button variant="secondary" size="big" label="" icon={<SendIcon color={C.text} />} disabled={shareDisabled} onPress={() => { lightHaptic(); onShare(); }} />
      <Button variant="secondary" size="big" label="" icon={<SaveIcon color={C.text} />} onPress={() => { successHaptic(); showToast({ message: 'Saved' }); }} />
    </FooterBar>
  );
}

export function NudgeSheet({ debts, colorOrder, billName, onClose }: { debts: MyDebt[]; colorOrder: string[]; billName: string; onClose: () => void }) {
  const myName = useMyName();
  const showToast = useShowToast();
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const rows: SheetRow[] = debts.map((d) => ({
    key: d.key, name: d.debt.from, index: Math.max(colorOrder.indexOf(d.debt.from), 0),
    sub: `${d.debt.from} owes ${d.debt.to}`, note: canRemind(d) ? undefined : "Isn't on Tab Rat yet", amount: d.debt.amount,
  }));
  // Nudging only reminds: everyone who can be sent something is, for what they owe.
  const reachable = debts.filter(canRemind);
  const send = async (close: (then?: () => void) => void) => {
    mediumHaptic();
    setSending(true);
    setError('');
    try {
      await sendReminders(reachable, myName);
      const names = [...new Set(reachable.map((d) => d.debt.from))];
      close(() => showToast({ message: names.length === 1 ? `Sent reminder to ${names[0]}` : `Sent reminders to ${names.length} rats`, Icon: BellIcon }));
    } catch (e) {
      setError(errorMessage(e, 'Could not send the reminder'));
      setSending(false);
    }
  };
  return (
    <BottomSheet title="Nudge" onClose={onClose}>
      {(close) => (
        <>
          <Text style={s.lead}>{debts.length === 1 ? 'A reminder' : 'Reminders'} about {billName || 'this bill'}:</Text>
          <PlainRows rows={rows} />
          {!!error && <Text style={s.error}>{error}</Text>}
          <ModalButtons>
            <Button variant="secondary" size="small" label="Cancel" onPress={() => close()} />
            <Button variant="primary" size="small" label={reachable.length > 1 ? `Send ${reachable.length} reminders` : 'Send reminder'} disabled={!reachable.length || sending} onPress={() => send(close)} />
          </ModalButtons>
        </>
      )}
    </BottomSheet>
  );
}

/**
 * Mark settled / Reopen: one sheet, two sections — who still owes and who's already paid — with the line that
 * acts on its own (Settle on the first, Reopen on the second) and one button at the bottom that acts on all of
 * them. They differ only in which comes first and which is open: Mark settled leads with who still owes,
 * Reopen with who's already paid. A line that's acted on moves to the other section, where its button undoes it.
 * `onConfirm` runs once the sheet has dropped; if it hands back an undo, the black Undo chip offers it.
 */
export function SettleSheet({ reopen: liveReopen, rows: owingRows, settledRows = [], onSettleRow, onReopenRow, onConfirm, onClose }: {
  reopen: boolean;
  /** Who still owes, with what. */
  rows: SheetRow[];
  /** Who's already paid. */
  settledRows?: SheetRow[];
  /** A line's own Settle: does it at once and hands back what undoes it. */
  onSettleRow?: RowAct;
  /** A line's own Reopen: the same. */
  onReopenRow?: (key: string) => () => void;
  /** The bottom button; `reopen` says which sheet it is. */
  onConfirm: (amounts: Record<string, number>, reopen: boolean) => (() => void) | void;
  onClose: () => void;
}) {
  const showToast = useShowToast();
  // The lines as they were when it opened, and the mode it opened in: settling the last rat from here mustn't
  // turn the sheet into a Reopen sheet under their finger.
  const [owing0] = useState(owingRows);
  const [paid0] = useState(settledRows);
  const [reopen] = useState(liveReopen);
  const [text, setText] = useState<Record<string, string>>({});
  // Lines acted on from here, by key: what puts each back.
  const [flipped, setFlipped] = useState<Record<string, () => void>>({});
  const [showOwing, setShowOwing] = useState(!reopen);
  const [showPaid, setShowPaid] = useState(reopen);

  const amountOf = (r: SheetRow) => {
    const n = text[r.key] === undefined ? r.amount : parseFloat(text[r.key]);
    return Number.isFinite(n) ? cents(n) : 0;
  };
  const owing = [...owing0.filter((r) => !flipped[r.key]), ...paid0.filter((r) => flipped[r.key])];
  const paid = [...paid0.filter((r) => !flipped[r.key]), ...owing0.filter((r) => flipped[r.key])];
  const flip = (key: string, back: (() => void) | undefined) => { if (back) setFlipped((f) => ({ ...f, [key]: back })); };
  const unflip = (key: string) => { flipped[key]?.(); setFlipped((f) => { const { [key]: _gone, ...rest } = f; return rest; }); };

  // What the bottom button acts on: the lines still owing (with their amounts), or the paid ones that can be taken back.
  const pickedOwing = owing0.filter((r) => !flipped[r.key] && amountOf(r) > 0.005).map((r) => ({ row: r, amount: amountOf(r) }));
  const pickedPaid = paid0.filter((r) => !flipped[r.key] && !r.locked);
  const count = reopen ? pickedPaid.length : pickedOwing.length;
  const total = pickedOwing.reduce((sum, x) => sum + x.amount, 0);

  const owingSection = owing.length > 0 && (
    <SheetSection key="owing" label="STILL OWE" open={showOwing} onToggle={() => setShowOwing((v) => !v)}>
      <View style={s.rows}>
        {owing.map((r) => (
          <RowLine key={r.key} r={r}>
            {flipped[r.key] ? (
              <>
                <Text style={s.amount}>{fmt(r.amount)}</Text>
                <Button variant="secondary" size="small" label="Settle" onPress={() => { mediumHaptic(); unflip(r.key); }} />
              </>
            ) : (
              <>
                {/* A field in the card colour, with its own $: it starts at what's owed and can be changed. */}
                <AppInput
                  style={s.amountField}
                  leading={<Text style={s.sub}>$</Text>}
                  value={text[r.key] ?? r.amount.toFixed(2)}
                  keyboardType="decimal-pad"
                  selectTextOnFocus
                  onChangeText={(v) => setText((x) => ({ ...x, [r.key]: sanitizeNumberInput(v) }))}
                />
                <Button variant="secondary" size="small" label="Settle" disabled={amountOf(r) < 0.005}
                  onPress={() => { mediumHaptic(); flip(r.key, onSettleRow?.(r.key, amountOf(r))); }} />
              </>
            )}
          </RowLine>
        ))}
      </View>
    </SheetSection>
  );
  const paidSection = paid.length > 0 && (
    <SheetSection key="paid" label="ALREADY PAID" open={showPaid} onToggle={() => setShowPaid((v) => !v)}>
      <View style={s.rows}>
        {paid.map((r) => (
          <RowLine key={r.key} r={r} muted>
            <CheckMark selected={false} color={C.success} />
            <Text style={s.settledAmount}>{fmt(r.amount)}</Text>
            {flipped[r.key] ? (
              <Button variant="secondary" size="small" label="Reopen" onPress={() => { mediumHaptic(); unflip(r.key); }} />
            ) : !r.locked && (
              <Button variant="secondary" size="small" label="Reopen" onPress={() => { mediumHaptic(); flip(r.key, onReopenRow?.(r.key)); }} />
            )}
          </RowLine>
        ))}
      </View>
    </SheetSection>
  );

  return (
    <BottomSheet title={reopen ? 'Reopen' : 'Mark settled'} onClose={onClose}>
      {(close) => (
        <>
          {reopen ? [paidSection, owingSection && cloneSpaced(owingSection, !!paidSection)] : [owingSection, paidSection && cloneSpaced(paidSection, !!owingSection)]}
          {!reopen && pickedOwing.length > 1 && <Text style={s.total}>Total {fmt(total)}</Text>}
          <ModalButtons>
            <Button variant="secondary" size="small" label="Cancel" onPress={() => close()} />
            <Button variant={reopen ? 'secondary' : 'primary'} filled={reopen} size="small"
              label={reopen ? (count > 1 ? 'Reopen all' : 'Reopen') : count > 1 ? 'Settle all' : 'Mark settled'} disabled={!count}
              onPress={() => {
                mediumHaptic();
                const amounts = Object.fromEntries(pickedOwing.map((x) => [x.row.key, x.amount]));
                close(() => { const undo = onConfirm(amounts, reopen); if (undo) showToast({ action: { label: 'Undo', onPress: undo } }); });
              }} />
          </ModalButtons>
        </>
      )}
    </BottomSheet>
  );
}

const s = StyleSheet.create({
  lead: { ...Type.note, color: C.textSub },
  rows: { gap: Spacing.sm },
  section: { gap: Spacing.sm },
  sectionToggle: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: Spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.xs },
  // The same text as a line on the Items tab.
  name: { ...Type.lineItem, color: C.text },
  sub: { ...Type.caption, color: C.textDim },
  amount: { ...Type.cardTitle, color: C.text },
  mutedText: { color: C.textDim },
  settledAmount: { ...Type.cardTitle, color: C.textSub, textDecorationLine: 'line-through' },
  amountField: { width: 104, height: 36, paddingHorizontal: 10, gap: 4 },
  total: { ...Type.pillLabel, color: C.textSub, textAlign: 'right' },
  error: { ...Type.caption, color: C.tripFg },
});
