import { useMemo } from 'react';
import { useSplitStore } from '@/store/useSplitStore';
import { calculateTripSettlement, fmt, toSettlementTabs, type Settlement } from '@/utils/calculator';
import { convertToBase, useExchangeRates } from '@/utils/currency';
import { expenseISODate } from '@/utils/date';
import { fromNames, toNames, type Households } from '@/utils/households';
import { sameName, useMyName } from '@/utils/sortPeople';
import type { SettlePayment, SplitRecord } from '@/types';

// Everything "who owes who" is built from, for one trip or one home month — shared by the
// dashboards and the receipts page so they always show the same numbers.

/** Recorded payments as settlement entries: paying someone back counts like covering their share. */
function paymentTabs(payments: { from: string; to: string; amount: number }[]) {
  return payments.map((p) => ({ paidByName: p.from, personAmounts: [{ name: p.to, amount: p.amount }] }));
}

/** Id of a payment standing in for a bill's own paid mark (`statusPaymentId(bill, rat)`), so it can be undone from the group's lists. */
export const statusPaymentId = (billId: string, personId: string) => `billstatus:${billId}:${personId}`;
/** A payment as settled, whatever an older version left it as (it used to wait for the person paid to confirm). */
const settledPayment = (p: SettlePayment): SettlePayment => (p.confirmed === false ? { ...p, confirmed: true } : p);
/** The payments that count, from a group's recorded ones: every one, whoever recorded it (the view-only link's too). */
export const countedPayments = <P extends SettlePayment>(payments: P[]) => payments.filter((p) => !isCopiedPayment(p)).map(settledPayment) as P[];

/** Payments an older version copied over when a bill was linked. The bill's marks are the truth now, so these are left out or they'd count twice. */
export const isCopiedPayment = (p: { id: string }) => p.id.startsWith('bill:');

/**
 * What rats have handed over on a group's bills through the bill's own "who's paid" marks, as payments to
 * whoever covered each bill (split across payers the way the share is). Counted with the group's
 * recorded payments, so settling a rat on a linked bill moves the group's balance, receipts and ledgers too.
 */
export function statusPayments(records: SplitRecord[]): SettlePayment[] {
  const out: SettlePayment[] = [];
  for (const r of records) {
    if (!r.paymentStatuses?.length || !r.fullPeople) continue;
    const entries = toSettlementTabs([r]).filter((e) => e.paidByName);
    for (const st of r.paymentStatuses) {
      const name = r.fullPeople.find((p) => p.id === st.personId)?.name;
      const share = name ? r.personAmounts?.find((a) => a.name === name)?.amount ?? 0 : 0;
      const handed = st.paid ? (st.amountPaid || share) : st.amountPaid;
      if (!name || share < 0.005 || handed < 0.005) continue;
      const ratio = Math.min(handed / share, 1);
      for (const e of entries) {
        if (e.paidByName === name) continue;
        const owed = e.personAmounts?.find((a) => a.name === name)?.amount ?? 0;
        if (owed * ratio < 0.005) continue;
        out.push({ id: `${statusPaymentId(r.id, st.personId)}:${e.paidByName}`, from: name, to: e.paidByName!, amount: Math.round(owed * ratio * 100) / 100, date: st.paidAt ?? r.date, recordedBy: name });
      }
    }
  }
  return out;
}

/** True when a trip's expenses span more than one currency, so totals need converting first. */
export function tripNeedsConversion(tabs: SplitRecord[], currency: string) {
  return new Set(tabs.map((t) => t.currency ?? currency)).size > 1;
}

/** A trip's expenses converted into `currency`; unchanged when there are no rates. `own` is what an
 *  expense without a currency of its own is in. */
export function convertTripTabs(tabs: SplitRecord[], currency: string, rates: Record<string, number> | null, own = currency): SplitRecord[] {
  if (!rates) return tabs;
  return tabs.map((t) => {
    const from = t.currency ?? own;
    if (from === currency) return t;
    return {
      ...t,
      currency,
      total: convertToBase(t.total, from, currency, rates),
      payers: t.payers?.map((p) => ({ ...p, amount: convertToBase(p.amount, from, currency, rates) })),
      personAmounts: t.personAmounts?.map((pa) => ({ ...pa, amount: convertToBase(pa.amount, from, currency, rates) })),
    };
  });
}

/** Who owes who after recorded payments — the same numbers every dashboard shows. `households` settle as one, by `me` when you're in it. */
export function settleUp(records: SplitRecord[], payments: { from: string; to: string; amount: number }[], households?: Households, me?: string | null) {
  return calculateTripSettlement([...toSettlementTabs(records), ...paymentTabs(payments)], { households, me });
}

export function expenseInMonth(r: SplitRecord, year: number, month: number) {
  const [y, mo] = expenseISODate(r).split('-').map(Number);
  return y === year && mo - 1 === month;
}

/** What `me` owes and is owed in a settlement. */
export function myBalance(settlement: Settlement[], me: string) {
  let owe = 0, owed = 0;
  // How many rats the user owes, and how many owe them.
  const oweTo = new Set<string>(), owedFrom = new Set<string>();
  if (me) {
    for (const t of settlement) {
      if (sameName(t.from, me)) { owe += t.amount; toNames(t).forEach((n) => oweTo.add(n.toLowerCase())); }
      if (sameName(t.to, me)) { owed += t.amount; fromNames(t).forEach((n) => owedFrom.add(n.toLowerCase())); }
    }
  }
  return { owe, owed, oweRats: oweTo.size, owedRats: owedFrom.size };
}

export function useTripSettleUp(tripId: string | undefined) {
  const { trips, history, tripPayments, tripViewCurrency, setTripViewCurrency } = useSplitStore();
  const trip = trips.find((t) => t.id === tripId);
  const me = useMyName();
  const own = trip?.currency ?? 'USD';

  // Newest first, the order the dashboard lists them in.
  const tabs = useMemo(() => history
    .filter((r) => r.tripId === tripId)
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()),
  [history, tripId]);

  // Nothing waits to be confirmed any more: payments recorded that way before count as settled.
  const ownPayments = useMemo(() => countedPayments((tripPayments ?? []).filter((p) => p.tripId === tripId)), [tripPayments, tripId]);

  // The currencies this trip deals in, and the one it's being shown in.
  const currencyOptions = useMemo(
    () => [...new Set([own, ...(trip?.currencies ?? []), ...tabs.map((t) => t.currency ?? own)])],
    [own, trip?.currencies, tabs],
  );
  const picked = tripViewCurrency[tripId ?? ''];
  const wanted = picked && currencyOptions.includes(picked) ? picked : own;

  // Multi-currency conversion — every trip-level total (settlement, per-person totals, category
  // breakdown, budget tracking) needs expenses converted into one common currency before summing,
  // not just labeled with its symbol after the fact. Only fetches rates when something actually
  // needs converting — the common single-currency case never touches the network. One table (the
  // trip's own currency) serves every view, so switching views never shifts what's been settled.
  const mixed = useMemo(() => tripNeedsConversion(tabs, own) || tabs.some((t) => (t.currency ?? own) !== own), [tabs, own]);
  const ownRates = useExchangeRates(own, mixed || wanted !== own);
  // Without rates, stay in the trip's own currency rather than put another's symbol on its numbers.
  const currency = wanted !== own && ownRates?.[wanted] ? wanted : own;
  const rates = useMemo(() => {
    if (!ownRates || currency === own) return ownRates;
    return Object.fromEntries(Object.entries(ownRates).map(([code, r]) => [code, r / ownRates[currency]]));
  }, [ownRates, currency, own]);
  const needsConversion = tabs.some((t) => (t.currency ?? own) !== currency);

  const convertedTabs = useMemo(() => convertTripTabs(tabs, currency, needsConversion ? rates : null, own), [tabs, needsConversion, rates, currency, own]);
  const payments = useMemo(() => [
    ...(currency === own ? ownPayments : ownPayments.map((p) => ({ ...p, amount: convertToBase(p.amount, own, currency, rates) }))),
    // Settled on a bill linked in: already in the shown currency, like the converted tabs they come from.
    ...statusPayments(convertedTabs),
  ], [ownPayments, convertedTabs, rates, currency, own]);

  const settlementInput = useMemo(() => [...toSettlementTabs(convertedTabs), ...paymentTabs(payments)], [convertedTabs, payments]);
  const settlement = useMemo(() => calculateTripSettlement(settlementInput, { households: trip?.households, me }), [settlementInput, trip?.households, me]);

  // Payments are stored, and budgets set, in the trip's own currency.
  const toOwn = (amount: number) => convertToBase(amount, currency, own, ownRates);
  const fromOwn = (amount: number) => convertToBase(amount, own, currency, rates);

  return {
    trip, currency, currencyOptions, setCurrency: (code: string) => setTripViewCurrency(tripId!, code), toOwn, fromOwn,
    tabs, convertedTabs, needsConversion, payments, settlementInput, settlement, rates,
  };
}

/**
 * A home: who owes who from every expense and payment it has ever had (what's unpaid carries over from one
 * month to the next), and the month in view (0-based `month`) — its expenses, for the list, the chart and the budget.
 */
export function useHomeSettleUp(homeId: string | undefined, year: number, month: number) {
  const { homes, history, homePayments } = useSplitStore();
  const home = homes.find((h) => h.id === homeId);
  const me = useMyName();

  const homeExpenses = useMemo(() => history
    .filter((r) => r.homeId === homeId)
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()),
  [history, homeId]);

  // The month in view is only a view: the balance below is all of them.
  const monthExpenses = useMemo(() => homeExpenses.filter((r) => expenseInMonth(r, year, month)), [homeExpenses, year, month]);

  const payments = useMemo(() => [
    ...countedPayments((homePayments ?? []).filter((p) => p.homeId === homeId)),
    ...statusPayments(homeExpenses),
  ], [homePayments, homeId, homeExpenses]);

  const settlementInput = useMemo(() => [...toSettlementTabs(homeExpenses), ...paymentTabs(payments)], [homeExpenses, payments]);
  const settlement = useMemo(() => calculateTripSettlement(settlementInput, { households: home?.households, me }), [settlementInput, home?.households, me]);

  return { home, homeExpenses, monthExpenses, payments, settlementInput, settlement };
}

/**
 * Whether this device's user may undo a payment: the person who was paid can, and so can whoever
 * marked it. Payments from before confirmations (no recordedBy) stay open to anyone, so old
 * mix-ups can still be fixed.
 */
export function canUndoPayment(p: SettlePayment, myName: string) {
  const isMe = (name: string) => !!myName && sameName(name, myName);
  return !p.recordedBy || isMe(p.to) || isMe(p.recordedBy);
}

/** Payments the payer marked that the person being paid hasn't confirmed yet. */
export const pendingPayments = <P extends SettlePayment>(payments: P[]) => payments.filter((p) => p.confirmed === false);

/** The text for nudging everyone who still owes `me` something in this group. */
export function remindMessage(settlement: Settlement[], me: string, groupName: string, currency: string) {
  const lines = settlement.filter((t) => sameName(t.to, me)).map((t) => `${t.from} owes ${me} ${fmt(t.amount, currency)}`);
  return `Reminder for ${groupName} on Tab Rat:\n${lines.join('\n')}`;
}
