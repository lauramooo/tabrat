import { useState } from 'react';
import { useSplitStore } from '@/store/useSplitStore';
import type { SplitRecord } from '@/types';

/** What a bill says, without what changes on its own (when it was saved, where its photo is kept, who made it). */
function billPrint(r: SplitRecord | undefined): string | null {
  if (!r) return null;
  const { id: _id, date: _date, imageUri: _uri, imageUrl: _url, joinCode: _code, ownerId: _owner, source: _source, ...rest } = r;
  return JSON.stringify(rest);
}

const openBill = () => {
  const s = useSplitStore.getState();
  return s.savedSplitId ? s.history.find((r) => r.id === s.savedSplitId) : undefined;
};

// The bill as it was when its card opened (or was last saved); null for a new bill, which hasn't been saved yet.
let baseline: string | null = null;

/** Called as a bill's card opens: what Save / Done on the Split tab measures against. */
export function markBillOpened() {
  baseline = billPrint(openBill());
}

/**
 * Whether the open bill has changed since its card opened — on any tab, not only Split — and what makes what's
 * there now the new starting point (Save). A new bill counts as changed until it's saved.
 */
export function useBillChanged() {
  const print = useSplitStore((s) => billPrint(s.savedSplitId ? s.history.find((r) => r.id === s.savedSplitId) : undefined));
  const [, bump] = useState(0);
  return {
    changed: baseline === null || print !== baseline,
    markSaved: () => { baseline = print; bump((n) => n + 1); },
  };
}
