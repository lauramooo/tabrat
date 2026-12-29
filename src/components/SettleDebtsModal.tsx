import { StyleSheet, View } from 'react-native';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { useSplitStore } from '@/store/useSplitStore';
import { fmt } from '@/utils/calculator';
import { mediumHaptic } from '@/utils/haptics';
import { sameName, useMyName } from '@/utils/sortPeople';
import type { MyDebt } from '@/utils/useMyDebts';
import type { PaymentMethod } from '@/types';
import { useState } from 'react';
import { Button, DateRangeField } from '@/components/design';
import { pauseNudges, useAutoNudges } from '@/lib/autoNudges';
import { syncUserId } from '@/lib/sync';
import { fmtDate, parseLocalDate } from '@/utils/date';
import { errorMessage } from '@/utils/errors';

/**
 * Under a debt Tab Rat is nudging you about: "waiting for payday" holds the nudges until a date you pick,
 * Snooze holds them a week, and either can be lifted. The person owed sees until when. Nothing shows when
 * nobody's set Tab Rat on this debt.
 */
export function HoldNudges({ debt }: { debt: MyDebt }) {
  const row = useAutoNudges((st) => st.rows.find((r) => r.toUser === syncUserId && r.kind === debt.kind && r.itemId === debt.itemId && (!debt.userId || debt.userIds.includes(r.fromUser))));
  const [payday, setPayday] = useState('');
  const [error, setError] = useState('');
  if (!row) return null;
  const hold = async (until: Date | null, reason: 'payday' | 'snooze') => {
    mediumHaptic();
    setError('');
    try { await pauseNudges(debt.kind, debt.itemId, until, reason); } catch (e) { setError(errorMessage(e, 'Could not hold the reminders')); }
  };
  if (row.pausedUntil) {
    return (
      <View style={s.hold}>
        <Text style={s.holdText}>Reminders held until {fmtDate(new Date(row.pausedUntil))}</Text>
        <Button variant="secondary" size="small" label="Lift" style={{ alignSelf: 'center' }} onPress={() => hold(null, 'snooze')} />
      </View>
    );
  }
  const inAWeek = () => { const d = new Date(); d.setDate(d.getDate() + 7); d.setHours(11, 0, 0, 0); return d; };
  return (
    <View style={{ gap: Spacing.xs }}>
      <Text style={s.holdText}>Tab Rat is reminding you about this. Need a bit?</Text>
      <View style={s.hold}>
        <DateRangeField single title="Payday" placeholder="Wait for payday" startDate={payday} clearable={false}
          onChange={(st) => { setPayday(st); const d = parseLocalDate(st); if (!isNaN(d.getTime())) { d.setHours(11, 0, 0, 0); void hold(d, 'payday'); } }}
          style={{ flex: 1 }} />
        <Button variant="secondary" size="small" label="Snooze a week" style={{ alignSelf: 'center' }} onPress={() => hold(inAWeek(), 'snooze')} />
      </View>
      {!!error && <Text style={s.holdText}>{error}</Text>}
    </View>
  );
}

/**
 * Records `amount` paid on one of Home's debts — a payment on a trip or home, a bill's running "paid so far" — and
 * hands back how to take it back (the Undo after Home's slide to settle). Null when there was nothing to record.
 */
export function useSettleDebt() {
  const myName = useMyName();
  const { history, addTripPayment, addHomePayment, removeTripPayment, removeHomePayment, setPersonPaid, logActivity } = useSplitStore();
  return ({ kind, itemId, debt, currency }: MyDebt, amount: number, method?: PaymentMethod): (() => void) | null => {
    mediumHaptic();
    if (kind === 'trip') { const id = addTripPayment(itemId, debt.from, debt.to, amount, myName, method); return () => removeTripPayment(id); }
    if (kind === 'home') { const id = addHomePayment(itemId, debt.from, debt.to, amount, myName, method); return () => removeHomePayment(id); }
    // A bill keeps a running "paid so far" per person instead of separate payments.
    const bill = history.find((r) => r.id === itemId);
    const person = bill?.fullPeople?.find((p) => sameName(p.name, debt.from));
    if (!person) return null;
    const status = bill?.paymentStatuses?.find((p) => p.personId === person.id);
    const before = status?.amountPaid ?? 0;
    setPersonPaid(itemId, person.id, amount >= debt.amount - 0.005, before + amount);
    logActivity({ kind: 'payment', tier: 'self', text: `You marked ${fmt(amount, currency)} settled from ${debt.from} to ${debt.to}`, title: `${debt.from} paid ${debt.to}`, sub: 'Settled', amount, currency });
    return () => setPersonPaid(itemId, person.id, !!status?.paid, before);
  };
}

const s = StyleSheet.create({
  hold: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  holdText: { ...Type.caption, color: C.textDim, flexShrink: 1 },
});
