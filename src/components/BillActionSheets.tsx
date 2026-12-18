import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { BellIcon } from '@/components/FigmaIcons';
import { BottomSheet, Button, useShowToast } from '@/components/design';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Radius, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { canRemind, sendReminders } from '@/lib/reminders';
import { fmt } from '@/utils/calculator';
import { errorMessage } from '@/utils/errors';
import { mediumHaptic } from '@/utils/haptics';
import { useMyName } from '@/utils/sortPeople';
import type { MyDebt } from '@/utils/useMyDebts';

/** One line of a sheet's details: the rat, what it is, and how much. */
export type SheetRow = { key: string; name: string; index: number; sub: string; amount: number };

function Rows({ rows }: { rows: SheetRow[] }) {
  return (
    <View style={s.rows}>
      {rows.map((r) => (
        <View key={r.key} style={s.row}>
          <Avatar name={r.name} index={r.index} size={36} />
          <View style={{ flex: 1 }}>
            <Text style={s.name} numberOfLines={1}>{r.name}</Text>
            <Text style={s.sub} numberOfLines={1}>{r.sub}</Text>
          </View>
          <Text style={s.amount}>{fmt(r.amount)}</Text>
        </View>
      ))}
    </View>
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
  const reachable = debts.filter(canRemind);
  const rows: SheetRow[] = debts.map((d) => ({
    key: d.key, name: d.debt.from, index: Math.max(colorOrder.indexOf(d.debt.from), 0),
    sub: canRemind(d) ? 'Will get a reminder' : "Isn't on Tab Rat yet", amount: d.debt.amount,
  }));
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
          <Rows rows={rows} />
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
export function SettleSheet({ reopen, rows, onConfirm, onClose }: { reopen: boolean; rows: SheetRow[]; onConfirm: () => (() => void) | void; onClose: () => void }) {
  const showToast = useShowToast();
  const total = rows.reduce((sum, r) => sum + r.amount, 0);
  return (
    <BottomSheet title={reopen ? 'Reopen' : 'Mark settled'} onClose={onClose}>
      {(close) => (
        <>
          <Text style={s.lead}>{reopen ? 'These go back to owing what’s left on this bill:' : 'This counts everything below as paid:'}</Text>
          <Rows rows={rows} />
          {rows.length > 1 && <Text style={s.total}>Total {fmt(total)}</Text>}
          <View style={s.buttons}>
            <Button variant="secondary" size="small" label="Cancel" onPress={() => close()} />
            <Button variant={reopen ? 'secondary' : 'primary'} filled={reopen} size="small" label={reopen ? 'Reopen' : 'Mark settled'} onPress={() => { mediumHaptic(); close(() => { const undo = onConfirm(); if (undo) showToast({ action: { label: 'Undo', onPress: undo } }); }); }} />
          </View>
        </>
      )}
    </BottomSheet>
  );
}

const s = StyleSheet.create({
  lead: { ...Type.note, color: C.textSub },
  rows: { gap: Spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, backgroundColor: C.card, borderRadius: Radius.lg, padding: Spacing.md },
  name: { ...Type.cardTitle, color: C.text },
  sub: { ...Type.caption, color: C.textDim },
  amount: { ...Type.cardTitle, color: C.text },
  total: { ...Type.pillLabel, color: C.textSub, textAlign: 'right' },
  error: { ...Type.caption, color: C.tripFg },
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.sm, marginTop: Spacing.sm },
});
