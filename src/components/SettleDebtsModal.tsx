import { useSplitStore } from '@/store/useSplitStore';
import { fmt } from '@/utils/calculator';
import { mediumHaptic } from '@/utils/haptics';
import { sameName, useMyName } from '@/utils/sortPeople';
import type { MyDebt } from '@/utils/useMyDebts';
import type { PaymentMethod } from '@/types';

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
