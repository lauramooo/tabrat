import { useEffect } from 'react';
import { CopiedToastHost, useShowToast } from '@/components/design';
import { useSplitStore } from '@/store/useSplitStore';
import { useDeletedExpense } from '@/utils/deletedExpense';

/** Listens for a delete (deleteWithUndo) and offers its Undo. */
function Listener() {
  const showToast = useShowToast();
  const record = useDeletedExpense((s) => s.record);
  useEffect(() => {
    if (!record) return;
    useDeletedExpense.setState({ record: null });
    showToast({ action: { label: 'Undo', onPress: () => useSplitStore.getState().restoreHistory(record) } });
  }, [record, showToast]);
  return null;
}

/** The Undo chip after deleting an expense, at the bottom of the page this sits in (put it last in the page). */
export function UndoDeleteChip() {
  return <CopiedToastHost><Listener /></CopiedToastHost>;
}
