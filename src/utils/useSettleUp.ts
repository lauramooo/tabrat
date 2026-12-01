import { useMemo } from 'react';
import { useSplitStore } from '@/store/useSplitStore';
import { calculateTripSettlement, toSettlementTabs, type Settlement } from '@/utils/calculator';
import { convertToBase, useExchangeRates } from '@/utils/currency';
import { expenseISODate } from '@/utils/date';
import { sameName } from '@/utils/sortPeople';
import type { SettlePayment } from '@/types';

// Everything "who owes who" is built from, for one trip or one home month — shared by the
// dashboards and the receipts page so they always show the same numbers.

/** Recorded payments as settlement entries: paying someone back counts like covering their share. */
function paymentTabs(payments: { from: string; to: string; amount: number }[]) {
  return payments.map((p) => ({ paidByName: p.from, personAmounts: [{ name: p.to, amount: p.amount }] }));
}

export function useTripSettleUp(tripId: string | undefined) {
  const { trips, history, tripPayments } = useSplitStore();
  const trip = trips.find((t) => t.id === tripId);
  const currency = trip?.currency ?? 'USD';

  // Newest first, the order the dashboard lists them in.
  const tabs = useMemo(() => history
    .filter((r) => r.tripId === tripId)
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()),
  [history, tripId]);

  const payments = useMemo(() => (tripPayments ?? []).filter((p) => p.tripId === tripId), [tripPayments, tripId]);

  // Multi-currency conversion — every trip-level total (settlement, per-person totals, category
  // breakdown, budget tracking) needs expenses converted into one common currency before summing,
  // not just labeled with the trip's symbol after the fact. Only fetches rates (and only converts)
  // when this trip's expenses actually span more than one currency — the common single-currency
  // case never touches the network.
  const needsConversion = useMemo(() => new Set(tabs.map((t) => t.currency ?? currency)).size > 1, [tabs, currency]);
  const exchangeRates = useExchangeRates(currency, needsConversion);
  const convertedTabs = useMemo(() => {
    if (!needsConversion) return tabs;
    return tabs.map((t) => {
      const from = t.currency ?? currency;
      if (from === currency) return t;
      return {
        ...t,
        total: convertToBase(t.total, from, currency, exchangeRates),
        personAmounts: t.personAmounts?.map((pa) => ({ ...pa, amount: convertToBase(pa.amount, from, currency, exchangeRates) })),
      };
    });
  }, [tabs, needsConversion, exchangeRates, currency]);

  const settlementInput = useMemo(() => [...toSettlementTabs(convertedTabs), ...paymentTabs(payments)], [convertedTabs, payments]);
  const settlement = useMemo(() => calculateTripSettlement(settlementInput), [settlementInput]);

  return { trip, currency, tabs, convertedTabs, needsConversion, payments, settlementInput, settlement };
}

/** One month (0-based `month`) of a home — its expenses and the payments recorded that month. */
export function useHomeSettleUp(homeId: string | undefined, year: number, month: number) {
  const { homes, history, homePayments } = useSplitStore();
  const home = homes.find((h) => h.id === homeId);

  const homeExpenses = useMemo(() => history
    .filter((r) => r.homeId === homeId)
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()),
  [history, homeId]);

  const monthExpenses = useMemo(() => homeExpenses.filter((r) => {
    const [y, mo] = expenseISODate(r).split('-').map(Number);
    return y === year && mo - 1 === month;
  }), [homeExpenses, year, month]);

  const payments = useMemo(() => (homePayments ?? []).filter((p) => {
    if (p.homeId !== homeId) return false;
    const d = new Date(p.date);
    return d.getFullYear() === year && d.getMonth() === month;
  }), [homePayments, homeId, year, month]);

  const settlementInput = useMemo(() => [...toSettlementTabs(monthExpenses), ...paymentTabs(payments)], [monthExpenses, payments]);
  const settlement = useMemo(() => calculateTripSettlement(settlementInput), [settlementInput]);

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

/**
 * Debts that confirmed payments fully cover and that are no longer active in the (payment-netted)
 * `settlement` — the PAID list. Measured against the payment-less `base` settlement so a pair's
 * "original amount owed" stays stable. A debt waiting on a confirmation is in neither list.
 * `locked` = only the person who was paid (or whoever marked it for them) can reopen it.
 */
export function closedDebts(base: Settlement[], settlement: Settlement[], payments: SettlePayment[], myName: string) {
  const activeKeys = new Set(settlement.map((t) => `${t.from}→${t.to}`));
  return base
    .map((t) => {
      const pair = payments.filter((p) => p.from === t.from && p.to === t.to && p.confirmed !== false);
      return {
        ...t,
        paid: pair.reduce((sum, p) => sum + p.amount, 0),
        locked: pair.some((p) => !canUndoPayment(p, myName)),
      };
    })
    .filter((t) => t.paid >= t.amount - 0.005 && !activeKeys.has(`${t.from}→${t.to}`));
}

/** Payments the payer marked that the person being paid hasn't confirmed yet. */
export const pendingPayments = <P extends SettlePayment>(payments: P[]) => payments.filter((p) => p.confirmed === false);
