import type { useRouter } from 'expo-router';
import { useSplitStore } from '@/store/useSplitStore';
import type { SplitRecord } from '@/types';

/**
 * Opens a trip's or home's expense the right way for what it is, in a sheet that rises from the bottom: a bill
 * (items + people) opens the full bill, same as from the Tabs list; a quick expense opens the quick-expense form.
 */
export function openGroupExpense(router: ReturnType<typeof useRouter>, record: SplitRecord, group: { tripId: string } | { homeId: string }) {
  if (record.source !== 'manual' && record.items && record.fullPeople) {
    useSplitStore.getState().loadSplit(record, true);
    router.push('/summary');
    return;
  }
  router.push({ pathname: '/group-expense' as any, params: { ...group, expenseId: record.id } });
}

export function openTripExpense(router: ReturnType<typeof useRouter>, record: SplitRecord, tripId: string) {
  openGroupExpense(router, record, { tripId });
}

/**
 * "Why do I owe this?": opens the statement behind one debt — a trip's or home's Balance with that rat's sheet
 * open (Balance sits on top of Expenses, so both are pushed), or the bill itself.
 */
export function openDebtStatement(router: ReturnType<typeof useRouter>, d: { kind: 'trip' | 'home' | 'bill'; itemId: string }, person: string) {
  if (d.kind === 'bill') {
    const bill = useSplitStore.getState().history.find((r) => r.id === d.itemId);
    if (!bill) return;
    useSplitStore.getState().loadSplit(bill, true);
    router.push('/summary');
    return;
  }
  router.push({ pathname: `/${d.kind}/[id]` as any, params: { id: d.itemId } });
  router.push({ pathname: `/${d.kind}/balance` as any, params: { [`${d.kind}Id`]: d.itemId, openRat: person } });
}

/** A trip's or home's Balance from outside the group (Home, a rat's page): Expenses pushed under it, as it always sits. */
export function openGroupBalance(router: ReturnType<typeof useRouter>, kind: 'trip' | 'home', id: string) {
  router.push({ pathname: `/${kind}/[id]` as any, params: { id } });
  router.push({ pathname: `/${kind}/balance` as any, params: { [`${kind}Id`]: id } });
}
