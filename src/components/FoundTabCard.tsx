import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { BillCard } from '@/components/BillCard';
import { GroupCard, homeMonthTotal, tripDates } from '@/components/GroupCard';
import { groupRat, homeKind, HOME_WHEN, tripKind } from '@/utils/groupKinds';
import { ItemAmount, ItemCaption } from '@/components/design';
import { fmt } from '@/utils/calculator';
import { fmtDateRange } from '@/utils/date';
import type { JoinPreview } from '@/lib/sync';
import { useSplitStore } from '@/store/useSplitStore';
import { useMyBalances } from '@/utils/useMyBalances';

/**
 * A tab you're already on, found by its join code and drawn as the Tabs page draws it. `fallback` when this phone
 * doesn't have it yet (it may not have synced).
 */
export function FoundTabCard({ code, onOpen, fallback = null }: {
  code: string;
  /** Tapping the card hands over what opens it (its page), for the caller to run once it has closed whatever it's in. */
  onOpen: (open: () => void) => void;
  fallback?: ReactNode;
}) {
  const router = useRouter();
  const { trips, homes, history, loadSplit } = useSplitStore();
  const balances = useMyBalances();
  const trip = trips.find((t) => t.joinCode === code);
  if (trip) {
    const balance = balances.trips.find((b) => b.trip.id === trip.id);
    return (
      <GroupCard kind={tripKind(trip)} rat={groupRat(tripKind(trip), trip)} title={trip.name} dates={tripDates(trip)} people={trip.people ?? []} photoUri={trip.photoUri}
        balance={balance} total={history.filter((r) => r.tripId === trip.id).reduce((sum, r) => sum + r.total, 0)}
        closed={trip.status === 'closed'}
        onPress={() => onOpen(() => router.push({ pathname: '/trip/[id]', params: { id: trip.id } } as any))} />
    );
  }
  const home = homes.find((h) => h.joinCode === code);
  if (home) {
    const balance = balances.homes.find((b) => b.home.id === home.id);
    return (
      <GroupCard kind={homeKind(home)} rat={groupRat(homeKind(home), home)} title={home.name} dates={HOME_WHEN} people={home.members}
        balance={balance} total={homeMonthTotal(history, home)} closed={home.status === 'closed'}
        onPress={() => onOpen(() => router.push({ pathname: '/home/[id]', params: { id: home.id } } as any))} />
    );
  }
  const bill = history.find((r) => r.joinCode === code);
  if (bill) {
    return <BillCard bill={bill} balance={balances.bills.find((b) => b.bill.id === bill.id)} closed={bill.status === 'closed'}
      onPress={() => onOpen(() => { loadSplit(bill, true); router.push('/summary'); })} />;
  }
  return <>{fallback}</>;
}

/**
 * A tab you haven't joined yet, as the Tabs page would draw it once you have: from what the server says about it
 * (`previewByCode`), with its total and what that is where your balance will go.
 */
export function JoinPreviewCard({ preview: p }: { preview: JoinPreview }) {
  const right = (
    <>
      <ItemAmount>{fmt(p.total, p.currency)}</ItemAmount>
      <ItemCaption>{p.kind === 'home' ? 'This month' : 'Total'}</ItemCaption>
    </>
  );
  if (p.kind === 'bill') {
    return (
      <BillCard right={right}
        bill={{ restaurantName: p.name, people: p.people, total: p.total, currency: p.currency, date: p.billDate ?? '', receiptDate: p.receiptDate }} />
    );
  }
  return (
    <GroupCard kind={p.kind} title={p.name} people={p.people} photoUri={p.photoUri} total={p.total} right={right}
      dates={p.kind === 'trip' ? (p.startDate ? fmtDateRange(p.startDate, p.endDate) : '') : 'Monthly'} />
  );
}
