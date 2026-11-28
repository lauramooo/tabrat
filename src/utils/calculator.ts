import type { Person, PersonSplit, ReceiptItem } from '@/types';
import { CURRENCIES } from '@/constants/currencies';

export function calculateSplits(
  items: ReceiptItem[],
  people: Person[],
  tax: number,
  tip: number,
  extraChargesTotal = 0,
): PersonSplit[] {
  const subtotalByPerson: Record<string, number> = {};
  people.forEach((p) => (subtotalByPerson[p.id] = 0));

  const itemSharesByPerson: Record<string, { item: ReceiptItem; share: number }[]> = {};
  people.forEach((p) => (itemSharesByPerson[p.id] = []));

  for (const item of items) {
    if (item.assignedTo.length === 0) continue;
    const share = item.price / item.assignedTo.length;
    for (const personId of item.assignedTo) {
      if (!(personId in subtotalByPerson)) continue;
      subtotalByPerson[personId] += share;
      itemSharesByPerson[personId].push({ item, share });
    }
  }

  const grandSubtotal = Object.values(subtotalByPerson).reduce((s, v) => s + v, 0);

  return people.map((person) => {
    const personSubtotal = subtotalByPerson[person.id];
    const ratio = grandSubtotal > 0 ? personSubtotal / grandSubtotal : 0;
    const taxShare = tax * ratio;
    const tipShare = tip * ratio;
    const extraShare = extraChargesTotal * ratio;
    return {
      person,
      itemShares: itemSharesByPerson[person.id],
      subtotal: personSubtotal,
      taxShare,
      tipShare,
      extraShare,
      total: personSubtotal + taxShare + tipShare + extraShare,
    };
  });
}

// Each participant's share of a single-amount expense, split equally — except people being treated
// (`covered`), who owe nothing; their shares are split equally among `coveredBy` on top of what
// those people already owe. Covered people still appear (at 0) so the expense shows who was there.
export function splitWithGifts(
  total: number,
  participants: string[],
  covered: string[] = [],
  coveredBy: string[] = [],
): Array<{ name: string; amount: number }> {
  const share = total / (participants.length || 1);
  const treated = participants.filter((p) => covered.includes(p));
  const payers = coveredBy.filter((p) => participants.includes(p) && !covered.includes(p));
  const extra = payers.length > 0 ? (share * treated.length) / payers.length : 0;
  return participants.map((name) => ({
    name,
    amount: payers.length > 0 && treated.includes(name) ? 0 : share + (payers.includes(name) ? extra : 0),
  }));
}

// Derived from the shared currency list (src/constants/currencies.ts) rather than a separate
// hardcoded map — previously this had its own drifted-out-of-sync copy of symbols that was
// missing most of the currencies selectable elsewhere in the app, so picking one of those showed
// its raw ISO code (e.g. "ARS37.62") instead of a symbol everywhere money gets formatted.
const CURRENCY_SYMBOLS: Record<string, string> = Object.fromEntries(
  CURRENCIES.map((c) => [c.code, c.symbol]),
);

export function getCurrencySymbol(code: string): string {
  return CURRENCY_SYMBOLS[code] ?? code;
}

export const fmt = (n: number, currency = 'USD') =>
  `${getCurrencySymbol(currency)}${n.toFixed(2)}`;

/** Strips a typed value down to digits, '.', and ',' — for number-only fields (amounts, qty, %). */
export const sanitizeNumberInput = (text: string) => text.replace(/[^0-9.,]/g, '');

export interface Settlement {
  from: string;
  to: string;
  amount: number;
}

type SettlementTab = { personAmounts?: Array<{ name: string; amount: number }>; paidByName?: string };

/**
 * How "who owes who" is worked out:
 * - `simple` — netted per pair only. Each person's debt stays with whoever paid for them, and two
 *   people who paid for each other cancel out. When someone else picks up a bill, their line with
 *   you shrinks and new lines appear for what everyone else owes them.
 * - `fewer` — everyone's overall balance is settled in as few payments as possible, which can
 *   route money through someone they didn't directly share a bill with.
 * Both leave every person's overall balance exactly the same; only who pays whom differs.
 */
export type SettleMode = 'simple' | 'fewer';

export function calculateTripSettlement(tabs: SettlementTab[], mode: SettleMode = 'simple'): Settlement[] {
  // owed[a][b] = how much a owes b, before netting against what b owes a
  const owed: Record<string, Record<string, number>> = {};
  const order: string[] = [];
  const note = (name: string) => { if (!order.includes(name)) order.push(name); };

  for (const tab of tabs) {
    if (!tab.paidByName || !tab.personAmounts) continue;
    const payer = tab.paidByName;
    note(payer);
    for (const { name, amount } of tab.personAmounts) {
      if (name === payer) continue;
      note(name);
      owed[name] ??= {};
      owed[name][payer] = (owed[name][payer] ?? 0) + amount;
    }
  }

  const pairs: Settlement[] = [];
  for (let i = 0; i < order.length; i++) {
    for (let j = i + 1; j < order.length; j++) {
      const a = order[i], b = order[j];
      const net = (owed[a]?.[b] ?? 0) - (owed[b]?.[a] ?? 0);
      if (net > 0.005) pairs.push({ from: a, to: b, amount: net });
      else if (net < -0.005) pairs.push({ from: b, to: a, amount: -net });
    }
  }
  if (mode === 'simple') return pairs.sort((x, y) => y.amount - x.amount);
  return minimizePayments(pairs);
}

// Collapses debts into each person's overall balance, then pays the biggest debtor to the biggest
// creditor until everyone's even — at most (people − 1) payments.
function minimizePayments(debts: Settlement[]): Settlement[] {
  // net[name] > 0 → owes money; < 0 → is owed money
  const net: Record<string, number> = {};
  for (const { from, to, amount } of debts) {
    net[from] = (net[from] ?? 0) + amount;
    net[to] = (net[to] ?? 0) - amount;
  }

  const debtors = Object.entries(net)
    .filter(([, v]) => v > 0.005)
    .map(([name, amt]) => ({ name, amt }))
    .sort((a, b) => b.amt - a.amt);
  const creditors = Object.entries(net)
    .filter(([, v]) => v < -0.005)
    .map(([name, amt]) => ({ name, amt: -amt }))
    .sort((a, b) => b.amt - a.amt);

  const results: Settlement[] = [];
  let di = 0, ci = 0;
  while (di < debtors.length && ci < creditors.length) {
    const d = debtors[di];
    const c = creditors[ci];
    const amt = Math.min(d.amt, c.amt);
    if (amt > 0.005) results.push({ from: d.name, to: c.name, amount: amt });
    d.amt -= amt;
    c.amt -= amt;
    if (d.amt < 0.005) di++;
    if (c.amt < 0.005) ci++;
  }
  return results;
}

// Saved expenses → settlement input. A bill split between several payers becomes one entry per
// payer, each carrying that payer's fraction of everyone's share — so each person owes each payer
// in proportion to what that payer put in, instead of the whole bill landing on the first payer.
export function toSettlementTabs<T extends SettlementTab & {
  payers?: Array<{ personId: string; amount: number }>;
  fullPeople?: Array<{ id: string; name: string }>;
  restaurantName?: string;
}>(records: T[]): Array<SettlementTab & { restaurantName?: string }> {
  return records.flatMap((r) => {
    const base = { restaurantName: r.restaurantName, personAmounts: r.personAmounts, paidByName: r.paidByName };
    const payers = (r.payers ?? [])
      .map((p) => ({ name: r.fullPeople?.find((fp) => fp.id === p.personId)?.name, amount: p.amount }))
      .filter((p): p is { name: string; amount: number } => !!p.name && p.amount > 0);
    const paidSum = payers.reduce((sum, p) => sum + p.amount, 0);
    if (payers.length < 2 || paidSum <= 0) return [base];
    return payers.map((p) => ({
      restaurantName: r.restaurantName,
      paidByName: p.name,
      personAmounts: r.personAmounts?.map((a) => ({ name: a.name, amount: (a.amount * p.amount) / paidSum })),
    }));
  });
}

// The expense lines behind one "from owes to" settlement: what `from` owes for bills `to` paid,
// minus (shown negative) what `to` owes for bills `from` paid — so the lines add up to the pair's
// net debt and a bill the debtor picked up shows as knocking their balance down.
export function settlementBreakdown(
  tabs: Array<SettlementTab & { restaurantName?: string }>,
  from: string,
  to: string,
): Array<{ name: string; amount: number }> {
  const lines: Array<{ name: string; amount: number }> = [];
  for (const t of tabs) {
    const label = t.restaurantName || 'Expense';
    if (t.paidByName === to) {
      const amt = t.personAmounts?.find((p) => p.name === from)?.amount ?? 0;
      if (amt > 0) lines.push({ name: label, amount: amt });
    } else if (t.paidByName === from) {
      const amt = t.personAmounts?.find((p) => p.name === to)?.amount ?? 0;
      if (amt > 0) lines.push({ name: `${label} (paid by ${from})`, amount: -amt });
    }
  }
  return lines;
}

type ReceiptRecord = SettlementTab & {
  restaurantName?: string;
  receiptDate?: string;
  date?: string;
  payers?: Array<{ personId: string; amount: number }>;
  fullPeople?: Array<{ id: string; name: string }>;
};

/** One person's view of a trip/home: what their share was, what they fronted, and how to settle. */
export interface PersonReceipt {
  /** Their portion of each expense they were part of, with who paid it. */
  shares: Array<{ name: string; date?: string; paidBy: string[]; amount: number }>;
  /** Sum of `shares` that have a payer — an expense with no payer isn't owed to anyone yet. */
  shareTotal: number;
  /** Expenses they paid, and how much of each they put in. */
  paid: Array<{ name: string; date?: string; amount: number }>;
  paidTotal: number;
  /** Settle-up payments already recorded, totalled per person. */
  sent: Array<{ name: string; amount: number }>;
  received: Array<{ name: string; amount: number }>;
  /** What's still left, straight from who owes who: lines they send, and lines sent to them. */
  toSend: Settlement[];
  toReceive: Settlement[];
  /** > 0 they're still owed this much overall; < 0 they still owe it. */
  balance: number;
}

export function personReceipt(
  records: ReceiptRecord[],
  payments: Array<{ from: string; to: string; amount: number }>,
  settlements: Settlement[],
  person: string,
): PersonReceipt {
  const shares: PersonReceipt['shares'] = [];
  const paid: PersonReceipt['paid'] = [];
  for (const r of records) {
    const label = r.restaurantName || 'Expense';
    const date = r.receiptDate || r.date;
    // Same per-payer split who owes who uses, so a multi-payer bill credits each payer their part.
    const entries = toSettlementTabs([r]).filter((e) => e.paidByName);
    const share = r.personAmounts?.find((a) => a.name === person)?.amount ?? 0;
    if (share > 0.005) shares.push({ name: label, date, paidBy: entries.map((e) => e.paidByName!), amount: share });
    const fronted = entries
      .filter((e) => e.paidByName === person)
      .reduce((sum, e) => sum + (e.personAmounts ?? []).reduce((s, a) => s + a.amount, 0), 0);
    if (fronted > 0.005) paid.push({ name: label, date, amount: fronted });
  }
  const shareTotal = shares.filter((x) => x.paidBy.length > 0).reduce((sum, x) => sum + x.amount, 0);
  const paidTotal = paid.reduce((sum, x) => sum + x.amount, 0);

  const totalBy = (list: Array<{ name: string; amount: number }>) => {
    const by: Record<string, number> = {};
    for (const { name, amount } of list) by[name] = (by[name] ?? 0) + amount;
    return Object.entries(by).map(([name, amount]) => ({ name, amount }));
  };
  const sent = totalBy(payments.filter((p) => p.from === person).map((p) => ({ name: p.to, amount: p.amount })));
  const received = totalBy(payments.filter((p) => p.to === person).map((p) => ({ name: p.from, amount: p.amount })));
  const sum = (list: Array<{ amount: number }>) => list.reduce((s, x) => s + x.amount, 0);

  return {
    shares,
    shareTotal,
    paid,
    paidTotal,
    sent,
    received,
    toSend: settlements.filter((t) => t.from === person),
    toReceive: settlements.filter((t) => t.to === person),
    balance: paidTotal - shareTotal + sum(sent) - sum(received),
  };
}
