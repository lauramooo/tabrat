import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { BellIcon } from '@/components/FigmaIcons';
import { AppInput, BottomSheet, Button, CheckMark, Chevron, FieldLabel, useShowToast } from '@/components/design';
import { PressBtn } from '@/components/PressBtn';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Radius, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { canRemind, sendReminders } from '@/lib/reminders';
import { fmt, sanitizeNumberInput } from '@/utils/calculator';
import { errorMessage } from '@/utils/errors';
import { mediumHaptic, selectionHaptic } from '@/utils/haptics';
import { useMyName } from '@/utils/sortPeople';
import type { MyDebt } from '@/utils/useMyDebts';

/** One line of a sheet's details: the rat, who owes whom ("Lei owes Laura"), and how much. `note` is a second line, only when there's something to warn of. */
export type SheetRow = { key: string; name: string; index: number; sub: string; amount: number; note?: string; /** Settled, but not by anyone here to take back. */ locked?: boolean };

const cents = (n: number) => Math.round(n * 100) / 100;

/**
 * What a sheet's rows come to as the user edits them: each row's amount (starting at what's owed) and
 * whether its check is on. `picked` is what the sheet's button acts on.
 */
function useRowEdits(rows: SheetRow[], initialDone: Record<string, () => void> = {}) {
  const [text, setText] = useState<Record<string, string>>({});
  // Lines settled one by one from the sheet: key -> what undoes it.
  const [done, setDone] = useState<Record<string, () => void>>(initialDone);
  const amountOf = (r: SheetRow) => {
    const t = text[r.key];
    const n = t === undefined ? r.amount : parseFloat(t);
    return Number.isFinite(n) ? cents(n) : 0;
  };
  const picked = rows.filter((r) => !done[r.key] && amountOf(r) > 0.005).map((r) => ({ row: r, amount: amountOf(r) }));
  return { text, setText, done, setDone, amountOf, picked };
}

function Rows({ rows, edits, editable, onSettleRow }: { rows: SheetRow[]; edits: ReturnType<typeof useRowEdits>; editable: boolean; onSettleRow?: (key: string, amount: number) => () => void }) {
  // Lines settled from here move under their own heading, muted like a group's settled payments, each with a Reopen to put it back.
  const open = rows.filter((r) => !edits.done[r.key]);
  const settled = rows.filter((r) => edits.done[r.key]);
  const [showSettled, setShowSettled] = useState(true);
  return (
    <>
      <View style={s.rows}>
        {open.map((r) => (
          <View key={r.key} style={s.row}>
            <Avatar name={r.name} index={r.index} size={36} />
            <View style={{ flex: 1 }}>
              <Text style={s.name} numberOfLines={1}>{r.sub}</Text>
              {!!r.note && <Text style={s.sub} numberOfLines={1}>{r.note}</Text>}
            </View>
            {editable ? (
              <>
                {/* A field in the card colour, with its own $: it starts at what's owed and can be changed. */}
                <AppInput
                  style={s.amountField}
                  leading={<Text style={s.sub}>$</Text>}
                  value={edits.text[r.key] ?? r.amount.toFixed(2)}
                  keyboardType="decimal-pad"
                  selectTextOnFocus
                  onChangeText={(v) => edits.setText((t) => ({ ...t, [r.key]: sanitizeNumberInput(v) }))}
                />
                <Button variant="secondary" size="small" label="Settle" disabled={edits.amountOf(r) < 0.005}
                  onPress={() => {
                    mediumHaptic();
                    const back = onSettleRow?.(r.key, edits.amountOf(r));
                    if (back) edits.setDone((d) => ({ ...d, [r.key]: back }));
                  }} />
              </>
            ) : (
              <Text style={s.amount}>{fmt(r.amount)}</Text>
            )}
          </View>
        ))}
      </View>
      {settled.length > 0 && (
        <View style={s.settled}>
          {/* The heading folds the list away, like a group's settled payments. */}
          <PressBtn style={s.settledToggle} onPress={() => { selectionHaptic(); setShowSettled((v) => !v); }} hitSlop={10} activeOpacity={0.6} noShadow accessibilityState={{ expanded: showSettled }}>
            {({ pressed }: { pressed: boolean }) => (
              <>
                <FieldLabel style={{ marginBottom: 0 }}>SETTLED</FieldLabel>
                <Chevron open={showSettled} pressed={pressed} color={C.textDim} size="small" />
              </>
            )}
          </PressBtn>
          {showSettled && settled.map((r) => (
            <View key={r.key} style={s.row}>
              <Avatar name={r.name} index={r.index} size={36} />
              <View style={{ flex: 1 }}>
                <Text style={[s.name, s.mutedText]} numberOfLines={1}>{r.sub}</Text>
                {!!r.note && <Text style={s.sub} numberOfLines={1}>{r.note}</Text>}
              </View>
              <CheckMark selected={false} color={C.success} />
              <Text style={s.settledAmount}>{fmt(edits.amountOf(r))}</Text>
              {!r.locked && <Button variant="secondary" size="small" label="Reopen"
                onPress={() => { mediumHaptic(); edits.done[r.key](); edits.setDone((d) => { const { [r.key]: _gone, ...rest } = d; return rest; }); }} />}
            </View>
          ))}
        </View>
      )}
    </>
  );
}

/**
 * Nudge: who'll be reminded about this bill and how much each owes. A rat who isn't on Tab Rat yet is
 * listed with a note, since there's nowhere in the app to send theirs.
 */
export function NudgeSheet({ debts, colorOrder, billName, onClose }: { debts: MyDebt[]; colorOrder: string[]; billName: string; onClose: () => void }) {
  const myName = useMyName();
  const showToast = useShowToast();
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const rows: SheetRow[] = debts.map((d) => ({
    key: d.key, name: d.debt.from, index: Math.max(colorOrder.indexOf(d.debt.from), 0),
    sub: `${d.debt.from} owes ${d.debt.to}`, note: canRemind(d) ? undefined : "Isn't on Tab Rat yet", amount: d.debt.amount,
  }));
  const edits = useRowEdits(rows);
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
          <Rows rows={rows} edits={edits} editable={false} />
          {!!error && <Text style={s.error}>{error}</Text>}
          <View style={s.buttons}>
            <Button variant="secondary" size="small" label="Cancel" onPress={() => close()} />
            <Button variant="primary" size="small" label={reachable.length > 1 ? `Send ${reachable.length} reminders` : 'Send reminder'} disabled={!reachable.length || sending} onPress={() => send(close)} />
          </View>
        </>
      )}
    </BottomSheet>
  );
}

/**
 * Mark settled / Reopen: what's about to be counted as paid, or put back to owing, and the one
 * button that does it. `onConfirm` runs once the sheet has dropped; if it hands back an undo, the black Undo chip offers it.
 */
export function SettleSheet({ reopen: liveReopen, rows: liveRows, settledRows = [], onReopenRow, onSettleRow, onConfirm, onClose }: { reopen: boolean; rows: SheetRow[]; /** Rats who were already settled before it opened: listed under Settled, each with a Reopen. */ settledRows?: SheetRow[]; onReopenRow?: (key: string) => void; onSettleRow?: (key: string, amount: number) => () => void; onConfirm: (amounts: Record<string, number>) => (() => void) | void; onClose: () => void }) {
  const showToast = useShowToast();
  // The lines as they were when it opened: one settled from here stays listed (in yellow) instead of vanishing.
  const [rows] = useState(() => [...liveRows, ...settledRows]);
  // And the sheet keeps the mode it opened in: settling the last rat here mustn't turn it into a Reopen sheet under their finger.
  const [reopen] = useState(liveReopen);
  const edits = useRowEdits(rows, Object.fromEntries(settledRows.map((r) => [r.key, () => onReopenRow?.(r.key)])));
  const total = edits.picked.reduce((sum, x) => sum + x.amount, 0);
  return (
    <BottomSheet title={reopen ? 'Reopen' : 'Mark settled'} onClose={onClose}>
      {(close) => (
        <>
          {reopen && <Text style={s.lead}>These go back to owing what’s left on this bill:</Text>}
          <Rows rows={rows} edits={edits} editable={!reopen} onSettleRow={onSettleRow} />
          {!reopen && rows.length - Object.keys(edits.done).length > 1 && <Text style={s.total}>Total {fmt(total)}</Text>}
          <View style={s.buttons}>
            <Button variant="secondary" size="small" label="Cancel" onPress={() => close()} />
            <Button variant={reopen ? 'secondary' : 'primary'} filled={reopen} size="small" label={reopen ? 'Reopen' : edits.picked.length > 1 ? 'Settle all' : 'Mark settled'} disabled={!reopen && !edits.picked.length} onPress={() => { mediumHaptic(); const amounts = Object.fromEntries(edits.picked.map((x) => [x.row.key, x.amount])); close(() => { const undo = onConfirm(amounts); if (undo) showToast({ action: { label: 'Undo', onPress: undo } }); }); }} />
          </View>
        </>
      )}
    </BottomSheet>
  );
}

const s = StyleSheet.create({
  lead: { ...Type.note, color: C.textSub },
  rows: { gap: Spacing.sm },
  // Set off from the open lines by a full step, like the sheet's other sections.
  settled: { gap: Spacing.sm, marginTop: Spacing.md },
  settledToggle: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: Spacing.xs },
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
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.sm, marginTop: Spacing.sm },
});
