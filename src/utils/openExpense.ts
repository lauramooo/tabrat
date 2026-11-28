import type { useRouter } from 'expo-router';
import { useSplitStore } from '@/store/useSplitStore';
import type { SplitRecord } from '@/types';

/**
 * Opens a trip expense the right way for what it is: a bill (items + people) opens the full bill
 * view, same as from the Feed; a quick expense opens the quick-expense form.
 */
export function openTripExpense(router: ReturnType<typeof useRouter>, record: SplitRecord, tripId: string) {
  if (record.source !== 'manual' && record.items && record.fullPeople) {
    useSplitStore.getState().loadSplit(record, true);
    router.push('/summary');
    return;
  }
  router.push({ pathname: '/trip/manual-entry' as any, params: { tripId, expenseId: record.id, direct: 'true' } });
}
