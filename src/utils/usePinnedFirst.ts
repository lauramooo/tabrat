import { useSplitStore } from '@/store/useSplitStore';

/** Pinned items first, in the order they were pinned; everything else keeps its usual order after. */
export function usePinnedFirst() {
  const pinned = useSplitStore((st) => st.pinned) ?? {};
  return <T,>(items: T[], idOf: (item: T) => string) => [
    ...items.filter((it) => pinned[idOf(it)]).sort((a, b) => pinned[idOf(a)] - pinned[idOf(b)]),
    ...items.filter((it) => !pinned[idOf(it)]),
  ];
}
