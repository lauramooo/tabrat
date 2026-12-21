import { useMemo } from 'react';
import { useSplitStore } from '@/store/useSplitStore';
import { useExchangeRatesFor } from '@/utils/currency';
import { useMyName } from '@/utils/sortPeople';
import { convertTripTabs, expenseInMonth, isCopiedPayment, myBalance, paymentInMonth, settleUp, statusPayments, tripNeedsConversion } from '@/utils/useSettleUp';
import type { Settlement } from '@/utils/calculator';
import type { Home, SplitRecord, Trip } from '@/types';

export interface Balance { owe: number; owed: number; currency: string }

/** A trip's, home's (this month) or bill's balance, plus how many expenses went into it. */
export interface ItemBalance extends Balance { expenses: number }

/** Where the user stands on one item, along with every debt still open on it. */
export type SettledItem = ItemBalance & { settlement: Settlement[] };

const standing = (settlement: Settlement[], me: string) => ({ settlement, ...myBalance(settlement, me) });

/** Where the user stands on one trip, home or bill, worded for its card or row. */
export function balanceText({ owe, owed, expenses }: ItemBalance): { label: string; amount?: number } {
  if (owe > 0.005) return { label: 'You owe', amount: owe };
  if (owed > 0.005) return { label: "You're owed", amount: owed };
  return { label: expenses === 0 ? 'No expenses' : 'All settled' };
}

/**
 * A standalone bill as who-owes-who: everyone owes the payer their share, minus whatever the
 * bill's "who's paid" marks say they've already handed over.
 */
/**
 * A standalone tab nobody has said who paid for: started, and never taken through the Pay step. There's
 * nothing to settle on it yet, so it's shown as a draft rather than as settled.
 */
export function isDraftBill(r: SplitRecord) {
  if (r.tripId || r.homeId) return false;
  return !(r.paidByName ?? r.payers?.[0]?.personId ?? r.paidById);
}

function billSettlement(r: SplitRecord) {
  const nameOf = (id?: string) => r.fullPeople?.find((p) => p.id === id)?.name;
  const payer = r.paidByName ?? nameOf(r.payers?.[0]?.personId ?? r.paidById);
  if (!payer) return [];
  const payments = (r.paymentStatuses ?? []).flatMap((st) => {
    const name = nameOf(st.personId);
    if (!name || name === payer) return [];
    const share = r.personAmounts?.find((pa) => pa.name === name)?.amount ?? 0;
    const amount = st.paid ? (st.amountPaid || share) : st.amountPaid;
    return amount > 0 ? [{ from: name, to: payer, amount }] : [];
  });
  return settleUp([{ ...r, paidByName: payer }], payments);
}

/**
 * What the device user owes and is owed across every open trip, home (this month) and standalone
 * bill — worked out the same way as each one's own dashboard, so the numbers match.
 */
export function useMyBalances() {
  const { trips, homes, history, tripPayments, homePayments, defaultCurrency } = useSplitStore();
  const me = useMyName();

  const openTrips = useMemo(() => trips
    .filter((t) => t.status !== 'closed')
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()), [trips]);

  // Trips whose expenses span several currencies need rates for the trip's own currency first.
  const conversionBases = openTrips
    .filter((t) => tripNeedsConversion(history.filter((r) => r.tripId === t.id), t.currency ?? 'USD'))
    .map((t) => t.currency ?? 'USD');
  const rates = useExchangeRatesFor(conversionBases);

  const tripBalances = useMemo(() => openTrips.map((trip): { trip: Trip } & SettledItem => {
    const currency = trip.currency ?? 'USD';
    const tabs = history.filter((r) => r.tripId === trip.id);
    const converted = convertTripTabs(tabs, currency, tripNeedsConversion(tabs, currency) ? rates[currency] ?? null : null);
    const payments = [...(tripPayments ?? []).filter((p) => p.tripId === trip.id && !isCopiedPayment(p)), ...statusPayments(converted)];
    return { trip, currency, expenses: tabs.length, ...standing(settleUp(converted, payments), me) };
  }), [openTrips, history, tripPayments, rates, me]);

  const homeBalances = useMemo(() => {
    const now = new Date();
    const [year, month] = [now.getFullYear(), now.getMonth()];
    return homes.filter((h) => h.status !== 'closed').map((home): { home: Home } & SettledItem => {
      const expenses = history.filter((r) => r.homeId === home.id && expenseInMonth(r, year, month));
      const payments = [...(homePayments ?? []).filter((p) => p.homeId === home.id && paymentInMonth(p, year, month) && !isCopiedPayment(p)), ...statusPayments(expenses)];
      return { home, currency: home.currency ?? 'USD', expenses: expenses.length, ...standing(settleUp(expenses, payments), me) };
    });
  }, [homes, history, homePayments, me]);

  const billBalances = useMemo(() => history
    .filter((r) => !r.tripId && !r.homeId && r.status !== 'closed')
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .map((bill): { bill: SplitRecord } & SettledItem => ({ bill, currency: bill.currency ?? 'USD', expenses: 1, ...standing(billSettlement(bill), me) })),
  [history, me]);

  // Currency is display-only, so the overall totals sum raw amounts under the default symbol.
  const all = [...tripBalances, ...homeBalances, ...billBalances];
  const total: Balance = {
    owe: all.reduce((sum, b) => sum + b.owe, 0),
    owed: all.reduce((sum, b) => sum + b.owed, 0),
    currency: defaultCurrency,
  };

  return { trips: tripBalances, homes: homeBalances, bills: billBalances, total };
}
