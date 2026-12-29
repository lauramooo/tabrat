import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { NudgeSheet, SettleUpSheet } from '@/components/BalanceDetailsModal';
import { PersonBillReceipt, usePersonBill } from '@/components/BillShareModal';
import { PersonLinksProvider } from '@/components/PersonLinks';
import { ReceiptPeek, type PeekAction, type PeekMore } from '@/components/ReceiptPeek';
import { useBillFigures } from '@/components/useBillFigures';
import { BellIcon, CheckCircleIcon, ReceiptIcon } from '@/components/FigmaIcons';
import { useSplitStore } from '@/store/useSplitStore';
import type { SplitRecord } from '@/types';
import { mediumHaptic } from '@/utils/haptics';
import { sameName, useMyName } from '@/utils/sortPeople';

/**
 * Opening a bill from a list (Home, All tabs, a rat's page). While it's open and you're on it, it opens on
 * your own receipt in a pop-up — See full tab opens the bill itself; More has Settle (its settle sheet), how to pay
 * whoever you owe, and Nudge (its nudge sheet) when you're owed; otherwise it goes
 * straight to the bill. `peek` is the pop-up, to render alongside the list.
 */
export function useOpenBill() {
  const router = useRouter();
  const loadSplit = useSplitStore((s) => s.loadSplit);
  const myName = useMyName();
  // One pop-up at a time — iOS won't present one over another: your receipt, or the settle sheet it led to
  // (closing that brings the receipt back, now showing what was settled).
  const [stage, setStage] = useState<'peek' | PeekNext | null>(null);
  const openFull = () => router.push('/summary');
  // Where closing the receipt goes back to, if it was opened from a pop-up (Home's Settle up sheet).
  const backTo = useRef<(() => void) | undefined>(undefined);
  const open = (bill: SplitRecord, balance?: { owe: number; owed: number }, onBack?: () => void) => {
    if (!bill.items || !bill.fullPeople) return;
    backTo.current = onBack;
    mediumHaptic();
    loadSplit(bill, true);
    const onIt = !!myName && bill.fullPeople.some((p) => sameName(p.name, myName));
    if (onIt && bill.status !== 'closed') setStage('peek');
    else openFull();
  };
  const peek = stage === 'peek'
    ? <BillPeek onClosed={(next) => { setStage(next === 'settle' || next === 'nudge' ? next : null); if (next === 'full') openFull(); else if (!next) backTo.current?.(); }} />
    : stage === 'settle' ? <BillSettle onClose={() => setStage('peek')} />
    : stage === 'nudge' ? <BillNudge onClose={() => setStage('peek')} /> : null;
  return { open, peek };
}

/** Who you settle with from the peek: what you owe, or — if you paid — everyone still owing you. */
function usePeekSettleRows() {
  const myName = useMyName();
  const { splits, owing, settleRows } = useBillFigures();
  const mine = splits.find((sp) => !!myName && sameName(sp.person.name, myName));
  if (!mine) return [];
  return owing.some((sp) => sp.person.id === mine.person.id) ? settleRows.filter((r) => r.key === mine.person.id) : settleRows;
}

/** The bill's Settle up sheet (Home's, on just this tab), opened from the peek once the peek has gone; closing it brings the peek back. */
function BillSettle({ onClose }: { onClose: () => void }) {
  const savedSplitId = useSplitStore((st) => st.savedSplitId);
  return <SettleUpSheet itemId={savedSplitId} mineOnly onClose={onClose} />;
}

/** The bill's nudge sheet, opened from the peek once the peek has gone. */
function BillNudge({ onClose }: { onClose: () => void }) {
  const { nudgeDebts } = useBillFigures();
  return <NudgeSheet debts={nudgeDebts} onClose={onClose} />;
}

type PeekNext = 'full' | 'settle' | 'nudge';

/** Your receipt for the bill just loaded, with See full tab and More (`ReceiptPeek`). */
function BillPeek({ onClosed }: { onClosed: (next: PeekNext | null) => void }) {
  const myName = useMyName();
  const people = useSplitStore((st) => st.people);
  const { splits } = useBillFigures();
  const mine = splits.find((sp) => !!myName && sameName(sp.person.name, myName));
  if (!mine) return null;
  // The links are set round it, so who you pay is looked up as the receipt itself does.
  const personLinks = Object.fromEntries(people.flatMap((p) => (p.userId ? [[p.name, p.userId]] : [])));
  return (
    <PersonLinksProvider value={personLinks}>
      <BillPeekContent mine={mine} personLinks={personLinks} onClosed={onClosed} />
    </PersonLinksProvider>
  );
}

function BillPeekContent({ mine, personLinks, onClosed }: {
  mine: ReturnType<typeof useBillFigures>['splits'][number]; personLinks: Record<string, string>;
  onClosed: (next: PeekNext | null) => void;
}) {
  const { savedSplitId, restaurantName } = useSplitStore();
  const { personPropsOf, nudgeDebts } = useBillFigures();
  const rows = usePeekSettleRows();
  const props = personPropsOf(mine);
  const r = usePersonBill(props);
  const payTargets = r.stamp === 'owe' && r.owesTone ? r.payTargets : [];
  const about = savedSplitId ? { kind: 'bill' as const, id: savedSplitId, name: restaurantName || 'Receipt' } : undefined;
  const actions: PeekAction<PeekNext>[] = [{ key: 'full', label: 'See full tab', Icon: ReceiptIcon }];
  const more: PeekMore<PeekNext>[] = [
    ...(rows.length > 0 ? [{ kind: 'go' as const, key: 'settle' as const, label: 'Settle', Icon: CheckCircleIcon }] : []),
    ...payTargets.map((target) => ({ kind: 'pay' as const, target, named: payTargets.length > 1, about })),
    ...(nudgeDebts.length > 0 ? [{ kind: 'go' as const, key: 'nudge' as const, label: 'Nudge', Icon: BellIcon }] : []),
  ];
  return (
    <ReceiptPeek actions={actions} more={more} personLinks={personLinks} onClosed={onClosed}>
      <PersonBillReceipt {...props} />
    </ReceiptPeek>
  );
}
