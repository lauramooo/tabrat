import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { NudgeSheet, SettleUpSheet } from '@/components/BalanceDetailsModal';
import { BellIcon, CheckCircleIcon, HomeTypeIcon, TripTypeIcon } from '@/components/FigmaIcons';
import { ReceiptPeek, type PeekAction, type PeekMore } from '@/components/ReceiptPeek';
import { PersonReceiptContent, usePayTargets } from '@/components/design/Receipts';
import { useSplitStore } from '@/store/useSplitStore';
import type { PaymentMethod, SettlePayment, SplitRecord } from '@/types';
import { personLedger, personReceipt, type Settlement } from '@/utils/calculator';
import { expenseISODate, fmtDateRange } from '@/utils/date';
import { selectionHaptic } from '@/utils/haptics';
import { membersOf, type Households } from '@/utils/households';
import { sameName, sortWithMeFirst, useMyName } from '@/utils/sortPeople';
import { useHomeSettleUp, useTripSettleUp } from '@/utils/useSettleUp';
import { groupLook, homeKind, tripKind } from '@/utils/groupKinds';
import { useMyBalances } from '@/utils/useMyBalances';
import { useMyDebts } from '@/utils/useMyDebts';

type Kind = 'trip' | 'home';
type Next = 'full' | 'settle' | 'nudge';


/**
 * Opening a trip or home from Home, as a bill opens (`useOpenBill`): while you're in it and it has expenses, it opens
 * on your own receipt — the statement its Balance shows for you (a home's for this month, as Home's card counts it) —
 * with See full trip / home and More: Settle, how to pay whoever you owe, and Nudge whoever owes you. Otherwise straight to the group. `peek` goes
 * alongside the page.
 */
export function useOpenGroup() {
  const router = useRouter();
  const myName = useMyName();
  const { trips, homes, history } = useSplitStore();
  // One pop-up at a time (iOS): the receipt, or the settle sheet it led to; closing that brings the receipt back.
  // `onBack`: where closing the receipt goes back to, if it was opened from a pop-up (Home's Settle up sheet).
  const [open, setOpen] = useState<{ kind: Kind; id: string; stage: Stage; onBack?: () => void } | null>(null);
  const openFull = (kind: Kind, id: string) =>
    router.push({ pathname: kind === 'trip' ? '/trip/[id]' : '/home/[id]', params: { id } } as any);
  const openGroup = (kind: Kind, id: string, onBack?: () => void) => {
    selectionHaptic();
    const members = kind === 'trip' ? trips.find((t) => t.id === id)?.people ?? [] : homes.find((h) => h.id === id)?.members ?? [];
    const inIt = !!myName && members.some((m) => sameName(m, myName));
    const any = history.some((r) => (kind === 'trip' ? r.tripId === id : r.homeId === id));
    if (inIt && any) setOpen({ kind, id, stage: 'peek', onBack });
    else openFull(kind, id);
  };
  const onClosed = (next: Next | null) => {
    if (!open) return;
    if (next === 'settle' || next === 'nudge') setOpen({ ...open, stage: next });
    else { setOpen(null); if (next === 'full') openFull(open.kind, open.id); else open.onBack?.(); }
  };
  const props = open && { id: open.id, stage: open.stage, onClosed, onSettled: () => setOpen({ ...open, stage: 'peek' }) };
  const peek = !props ? null : open!.kind === 'trip' ? <TripPeek {...props} /> : <HomePeek {...props} />;
  return { openGroup, peek };
}

type Stage = 'peek' | 'settle' | 'nudge';
type PeekProps = { id: string; stage: Stage; onClosed: (next: Next | null) => void; onSettled: () => void };

function TripPeek(props: PeekProps) {
  const myName = useMyName();
  const addTripPayment = useSplitStore((s) => s.addTripPayment);
  const removeTripPayment = useSplitStore((s) => s.removeTripPayment);
  const { trip, currency, toOwn, convertedTabs, payments, settlement } = useTripSettleUp(props.id);
  if (!trip) return null;
  return (
    <GroupPeek {...props} kind="trip" noun={groupLook(tripKind(trip)).noun} title={trip.name} subtitle={trip.startDate ? fmtDateRange(trip.startDate, trip.endDate) : undefined}
      people={trip.people ?? []} households={trip.households} personLinks={trip.personLinks ?? {}} currency={currency}
      expenses={convertedTabs} payments={payments} settlement={settlement}
      onPay={(d, amount, method) => addTripPayment(trip.id, d.from, d.to, toOwn(amount), myName, method)}
      onRemovePayment={removeTripPayment} />
  );
}

function HomePeek(props: PeekProps) {
  const myName = useMyName();
  const addHomePayment = useSplitStore((s) => s.addHomePayment);
  const removeHomePayment = useSplitStore((s) => s.removeHomePayment);
  // Every month: what's unpaid carries over, as Home's card counts it.
  const now = new Date();
  const { home, homeExpenses, payments, settlement } = useHomeSettleUp(props.id, now.getFullYear(), now.getMonth());
  if (!home) return null;
  return (
    <GroupPeek {...props} kind="home" noun={groupLook(homeKind(home)).noun} title={home.name}
      subtitle="All months"
      people={home.members} households={home.households} personLinks={home.personLinks ?? {}} currency={home.currency ?? 'USD'}
      expenses={homeExpenses} payments={payments} settlement={settlement}
      onPay={(d, amount, method) => addHomePayment(home.id, d.from, d.to, amount, myName, method)}
      onRemovePayment={removeHomePayment} />
  );
}

function GroupPeek({ id, kind, noun, stage, title, subtitle, people: inGroup, households, personLinks, currency, expenses, payments, settlement, onPay, onRemovePayment, onClosed, onSettled }: PeekProps & {
  kind: Kind;
  /** What it calls itself: "See full event". */
  noun: string;
  title: string; subtitle?: string; people: string[]; households?: Households; personLinks: Record<string, string>; currency: string;
  expenses: SplitRecord[]; payments: SettlePayment[]; settlement: Settlement[];
  onPay: (debt: Settlement, amount: number, method?: PaymentMethod) => string;
  onRemovePayment: (id: string) => void;
}) {
  const myName = useMyName();
  const people = sortWithMeFirst(inGroup, myName);
  const me = people.find((p) => sameName(p, myName)) ?? myName;
  // You, with whoever you share money with here.
  const mineToo = membersOf(households, myName, me);
  // Oldest first, by the day each expense counts toward — the order a statement reads in (as Balance has it).
  const records = useMemo(
    () => [...expenses].sort((a, b) => expenseISODate(a).localeCompare(expenseISODate(b)) || a.date.localeCompare(b.date)),
    [expenses],
  );
  // Settle is your side of it: what you owe and what you're owed.
  const mine = settlement.filter((d) => sameName(d.from, me) || sameName(d.to, me));
  // Whoever owes you here, to nudge.
  const { owedToMe } = useMyDebts(useMyBalances());
  const nudgeDebts = owedToMe.filter((d) => d.itemId === id);
  const receipt = personReceipt(records, payments.filter((x) => x.confirmed !== false), settlement, me, mineToo);
  // Whoever you pay, with the way they like to be paid (their accounts through the group's links).
  const linked = useMemo(() => Object.entries(personLinks).map(([name, userId]) => ({ name, userId })), [personLinks]);
  const payTargets = usePayTargets(receipt.toSend.map((t) => ({ name: t.to, amount: t.amount, all: t.toAll })), (n) => people.indexOf(n), linked);

  if (stage === 'settle') {
    return <SettleUpSheet itemId={id} mineOnly onClose={onSettled} />;
  }
  if (stage === 'nudge') return <NudgeSheet debts={nudgeDebts} onClose={onSettled} />;
  const actions: PeekAction<Next>[] = [
    { key: 'full', label: `See full ${noun}`, Icon: kind === 'trip' ? TripTypeIcon : HomeTypeIcon },
  ];
  const about = { kind, id, name: title };
  const more: PeekMore<Next>[] = [
    ...(mine.length > 0 ? [{ kind: 'go' as const, key: 'settle' as const, label: 'Settle', Icon: CheckCircleIcon }] : []),
    ...payTargets.map((target) => ({ kind: 'pay' as const, target, named: payTargets.length > 1, currency, about })),
    ...(nudgeDebts.length > 0 ? [{ kind: 'go' as const, key: 'nudge' as const, label: 'Nudge', Icon: BellIcon }] : []),
  ];
  return (
    <ReceiptPeek actions={actions} more={more} personLinks={personLinks} onClosed={onClosed}>
      <PersonReceiptContent person={me} index={Math.max(people.indexOf(me), 0)} people={people} receipt={receipt}
        ledger={personLedger(records, payments, me, mineToo)} currency={currency} title={title} subtitle={subtitle} />
    </ReceiptPeek>
  );
}
