import { create } from 'zustand';
import { useSplitStore } from '@/store/useSplitStore';
import type { SplitRecord } from '@/types';

/**
 * Deleting an expense or bill takes it away at once and offers the black Undo chip for a few seconds, instead
 * of asking first. The page doing the deleting may be closing (the edit pop-up), so the chip is shown by
 * whatever page is underneath: it renders <UndoDeleteChip /> (src/components/UndoDeleteChip.tsx).
 */
export const useDeletedExpense = create<{ record: SplitRecord | null }>(() => ({ record: null }));

export function deleteWithUndo(id: string) {
  const record = useSplitStore.getState().history.find((r) => r.id === id);
  if (!record) return;
  useSplitStore.getState().deleteHistory(id);
  useDeletedExpense.setState({ record });
}
