import { membersOf, payerFor } from '@/utils/households';
import type { ExtraCharge, Person, PersonSplit, ReceiptItem } from '@/types';
import { CURRENCIES } from '@/constants/currencies';
import { expenseISODate } from '@/utils/date';

/**
 * What a bill's extra charges add up to: discounts subtract, and a charge the user has opted out
 * of (`skipped` — a card surcharge on a bill being paid in cash) doesn't count at all.
 *
 * The one place this sum is worked out. Every screen that shows a bill total has to agree on it,
 * so none of them may reduce over `extraCharges` themselves.
 */
export function chargesTotal(charges: ExtraCharge[] = []): number {
  return charges.reduce((sum, c) => (c.skipped ? sum : sum + (c.isDiscount ? -c.amount : c.amount)), 0);
}

/** The card-surcharge charge on a bill, if the receipt printed a separate card total. */
export const cardCharge = (charges: ExtraCharge[] = []) => charges.find((c) => c.cardOnly);

/**
 * What to call the card surcharge, in the receipt's own words — "Non-Cash" becomes "Non-cash
 * charge" — so the line the user sees matches the line they're reading off the paper.
 */
export function cardChargeName(label?: string): string {
  const cleaned = (label ?? '').replace(/total/gi, '').replace(/[()]/g, '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'Card charge';
  const lower = cleaned.toLowerCase();
  const named = /(charge|fee|surcharge|price)$/.test(lower) ? lower : `${lower} charge`;
  return named.charAt(0).toUpperCase() + named.slice(1);
}

/**
 * What the receipt calls the other way of paying, as a way of paying rather than as a charge:
 * "Non-cash charge" is the charge, "Non-cash" is the button. Receipts word this every which way —
 * "Credit", "Card Price", "Non-Cash" — and a bill is only checkable against the paper it came
 * from if the app says it back exactly, so nothing here is normalised to "Card" but an unnamed one.
 */
export function cardMethodName(c?: ExtraCharge): string {
  const stripped = (c?.name ?? '').replace(/\b(charge|fee|surcharge|price)\b/gi, '').replace(/\s+/g, ' ').trim();
  if (!stripped) return 'Card';
  return stripped.charAt(0).toUpperCase() + stripped.slice(1).toLowerCase();
}

/** How the bill is being paid — a bill with no card surcharge on it is always 'cash'. */
export const paymentMethodOf = (charges: ExtraCharge[] = []): 'cash' | 'card' => {
  const c = cardCharge(charges);
  return c && !c.skipped ? 'card' : 'cash';
};

// A charge the restaurant adds in place of a tip. Named every which way on paper — "Service
// Charge 18%", "SERVICE FEE", "Gratuity", "Servicio" — so it's matched on the word, not the whole
// name.
export const SERVICE_CHARGE_RE = /\b(service|svc|serv\.?\s*chg|gratuity|grat|servicio|servizio|propina|pourboire|trinkgeld|tip|large party|big party|party size|auto[- ]?grat\w*|mandatory tip|house charge)\b/i;

/** Is this charge the tip under another name — one the restaurant has already added? */
export const isServiceCharge = (c: ExtraCharge) =>
  !c.cardOnly && !c.isDiscount && SERVICE_CHARGE_RE.test(c.name);

/**
 * Was this charge printed on the receipt, rather than added here? The card surcharge only ever comes
 * from the receipt's two totals; a charge says so itself (`onBill`) unless it was read before that was
 * recorded, which on a scanned bill means it was printed. Targeted discounts are always the user's.
 */
export const isOnBill = (c: ExtraCharge, scanned: boolean): boolean =>
  !c.itemId && !c.personIds?.length && (!!c.cardOnly || (c.onBill ?? scanned));

/** The service charge on a bill, if the receipt printed one. */
export const serviceCharge = (charges: ExtraCharge[] = []) => charges.find(isServiceCharge);

/**
 * A service charge's own name, as printed but tidied: the rate comes out — "Service Charge 18%"
 * becomes "Service charge" — because the rate has its own box beside the amount.
 */
export function serviceChargeName(c: ExtraCharge): string {
  const stripped = c.name.replace(/\(?\s*\d+(\.\d+)?\s*%\s*\)?/g, '').replace(/\s+/g, ' ').trim();
  const lower = (stripped || 'service charge').toLowerCase();
  return `${lower.charAt(0).toUpperCase()}${lower.slice(1)}`;
}

/**
 * What a charge is called on screen: the receipt's own word for it, tidied. A service charge is
 * never relabelled as a tip — whoever reads the bill reads "Service charge" or "Gratuity" on
 * paper, and seeing the same words back is what makes the figure checkable. That it stands in for
 * the tip is said once, by the notice over the line items, not carried on every label.
 */
export function chargeLabel(c: ExtraCharge): string {
  if (isServiceCharge(c)) return serviceChargeName(c);
  // Any rate the receipt printed in the name is already in the rate column beside the amount.
  const stripped = c.name.replace(/\(?\s*\d+(\.\d+)?\s*%\s*\)?/g, '').replace(/\s+/g, ' ').trim();
  return stripped || c.name;
}

/**
 * A charge said both ways at once — "18% ($9.00)" — since a receipt prints one of the two and
 * whoever is checking it wants the other. `base` is what the rate is a rate of: the subtotal for
 * a service charge, the cash total for a card surcharge. A whole number stays whole, because a
 * bill printing "18%" shouldn't come back as "18.0%"; with no base to measure against, the amount
 * stands alone. Shared so the page and every pop-up quoting the same charge quote it identically.
 */
export function rateAndAmount(amount: number, base: number, currency?: string): string {
  const money = fmt(amount, currency);
  const rate = rateOf(amount, base);
  return rate ? `${rate} (${money})` : money;
}

/**
 * Just the rate from the above — "4%" — or '' when there's no base to measure against. Exported
 * for the charges list on the Items tab, which sets the rate and the money in two different
 * weights and so can't take them as one string; it still has to work the rate out the same way.
 */
export function rateOf(amount: number, base: number): string {
  if (!(base > 0) || !(amount > 0)) return '';
  const pct = (amount / base) * 100;
  // One decimal at most, and none when it rounds to a whole number: 17.96 reads as 18%, not 18.0%.
  return `${Math.round(pct * 10) / 10}%`;
}

/**
 * Is the whole bill being split equally — every item against every rat, nobody with items of their
 * own? A receipt for that bill is read differently: there's no point itemising the same divided
 * fractions on everyone's copy, so it prints the bill as the restaurant printed it and divides once
 * at the bottom.
 */
export const isEvenSplit = (items: ReceiptItem[] = [], people: Person[] = [], charges: ExtraCharge[] = []) =>
  people.length > 1 && items.length > 0 && items.every((i) => i.assignedTo.length === people.length)
  // A discount that went to some people (or one item) means the bill total isn't what each person divides.
  && !charges.some(isTargeted);

/** A discount that goes to one item or to some of the people, rather than being shared out over the bill. */
export function isTargeted(c: ExtraCharge): boolean {
  return !!c.isDiscount && !c.skipped && !c.cardOnly && (!!c.itemId || !!c.personIds?.length);
}

/** The charges that are shared out over everyone in proportion to what they ordered. */
export const sharedCharges = (charges: ExtraCharge[] = []): ExtraCharge[] => charges.filter((c) => !isTargeted(c));

/**
 * Each person's share of the bill. `charges` is the bill's own list (or, as it used to be, the one
 * figure they came to): the ordinary ones are shared out by what each person ordered; a discount on
 * one item comes off that item for the people on it, and a coupon, gift card or credit for some
 * people comes off just theirs, evenly. Tax and tip follow what each person ended up with.
 */
export function calculateSplits(
  items: ReceiptItem[],
  people: Person[],
  tax: number,
  tip: number,
  charges: ExtraCharge[] | number = 0,
): PersonSplit[] {
  const list = Array.isArray(charges) ? charges : [];
  const extraChargesTotal = Array.isArray(charges) ? chargesTotal(sharedCharges(charges)) : charges;
  const targeted = list.filter(isTargeted);

  const subtotalByPerson: Record<string, number> = {};
  // What's come off each person's own items, which tax and tip are then worked out after…
  const itemOffByPerson: Record<string, number> = {};
  // …and every discount that went to them, for the receipt.
  const discountsByPerson: Record<string, { id: string; label: string; amount: number }[]> = {};
  people.forEach((p) => { subtotalByPerson[p.id] = 0; itemOffByPerson[p.id] = 0; discountsByPerson[p.id] = []; });

  const itemSharesByPerson: Record<string, { item: ReceiptItem; share: number }[]> = {};
  people.forEach((p) => (itemSharesByPerson[p.id] = []));

  for (const item of items) {
    if (item.assignedTo.length === 0) continue;
    const share = item.price / item.assignedTo.length;
    const here = item.assignedTo.filter((id) => id in subtotalByPerson);
    for (const personId of here) {
      subtotalByPerson[personId] += share;
      itemSharesByPerson[personId].push({ item, share });
    }
    // Discounts on this item, but never more than it cost.
    const onItem = targeted.filter((c) => c.itemId === item.id);
    const asked = onItem.reduce((s, c) => s + c.amount, 0);
    const scale = asked > item.price && asked > 0 ? item.price / asked : 1;
    for (const c of onItem) {
      for (const personId of here) {
        const off = (c.amount * scale) / item.assignedTo.length;
        itemOffByPerson[personId] += off;
        discountsByPerson[personId].push({ id: c.id, label: chargeLabel(c), amount: -off });
      }
    }
  }
  // A coupon, gift card or credit for some people: the same amount each, or in line with what each ordered.
  for (const c of targeted.filter((x) => !x.itemId)) {
    const who = (c.personIds ?? []).filter((id) => id in discountsByPerson);
    const weight = (id: string) => subtotalByPerson[id];
    const weights = who.reduce((s, id) => s + weight(id), 0);
    const byOrder = c.splitBy === 'proportional' && weights > 0;
    for (const id of who) discountsByPerson[id].push({ id: c.id, label: chargeLabel(c), amount: -(byOrder ? (c.amount * weight(id)) / weights : c.amount / who.length) });
  }

  const net = (id: string) => subtotalByPerson[id] - itemOffByPerson[id];
  const grandSubtotal = people.reduce((s, p) => s + net(p.id), 0);

  return people.map((person) => {
    const personSubtotal = subtotalByPerson[person.id];
    const ratio = grandSubtotal > 0 ? net(person.id) / grandSubtotal : 0;
    const taxShare = tax * ratio;
    const tipShare = tip * ratio;
    const extraShare = extraChargesTotal * ratio;
    const adjustments = discountsByPerson[person.id];
    const adjusted = adjustments.reduce((s, d) => s + d.amount, 0);
    // A coupon can't take someone below nothing.
    const total = Math.max(0, personSubtotal + taxShare + tipShare + extraShare + adjusted);
    return {
      person,
      itemShares: itemSharesByPerson[person.id],
      subtotal: personSubtotal,
      taxShare,
      tipShare,
      extraShare,
      ...(adjustments.length ? { adjustments } : {}),
      total,
    };
  });
}

// People being treated (`covered`) owe nothing; their shares are split equally among `coveredBy`
// on top of what those people already owe. Covered people still appear (at 0) so the expense shows
// who was there. Shared by single-amount expenses and itemized bills.
export function applyGifts(
  amounts: Array<{ name: string; amount: number }>,
  covered: string[] = [],
  coveredBy: string[] = [],
): Array<{ name: string; amount: number }> {
  const names = amounts.map((a) => a.name);
  const treated = covered.filter((p) => names.includes(p));
  // Whoever is covering needn't have been on it: they're added, owing just what they cover.
  const payers = coveredBy.filter((p) => !treated.includes(p));
  if (treated.length === 0 || payers.length === 0) return amounts;
  const pot = amounts.filter((a) => treated.includes(a.name)).reduce((sum, a) => sum + a.amount, 0);
  const outside = payers.filter((p) => !names.includes(p)).map((name) => ({ name, amount: 0 }));
  return [...amounts, ...outside].map(({ name, amount }) => ({
    name,
    amount: treated.includes(name) ? 0 : amount + (payers.includes(name) ? pot / payers.length : 0),
  }));
}

// Each participant's share of a single-amount expense, split equally — with any gifts applied.
export function splitWithGifts(
  total: number,
  participants: string[],
  covered: string[] = [],
  coveredBy: string[] = [],
): Array<{ name: string; amount: number }> {
  const share = total / (participants.length || 1);
  return applyGifts(participants.map((name) => ({ name, amount: share })), covered, coveredBy);
}

/**
 * A total split evenly to the cent, so the shares add up exactly. Whatever cents don't divide evenly go one
 * each to the payer first (they're owed a cent less, nobody else pays more), then down the list. The form
 * says so under the split (`oddCentNote`).
 */
export function equalShares(total: number, participants: string[], payer?: string | null): Array<{ name: string; amount: number }> {
  if (participants.length === 0) return [];
  const order = payer && participants.includes(payer) ? [payer, ...participants.filter((p) => p !== payer)] : participants;
  const parts = splitByWeights(total, order.map(() => 1));
  return participants.map((name) => ({ name, amount: parts[order.indexOf(name)] }));
}

/** "Ana covers the extra 2¢" — who an even split's leftover cents fall to; null when it divides evenly. */
export function oddCentNote(total: number, participants: string[], payer: string | null | undefined, currency?: string): string | null {
  if (participants.length < 2 || !(total > 0)) return null;
  const shares = equalShares(total, participants, payer);
  const low = Math.min(...shares.map((x) => x.amount));
  const extra = shares.filter((x) => x.amount > low + 0.001);
  if (extra.length === 0) return null;
  const cent = currency && ['JPY', 'KRW'].includes(currency) ? 'unit' : '¢';
  const payerTakes = payer && extra.length === 1 && extra[0].name === payer;
  return `${fmt(low, currency)} each${payerTakes ? `; ${payer} covers the extra 1${cent}` : `; ${extra.map((x) => x.name).join(', ')} ${extra.length === 1 ? 'covers' : 'each cover'} an extra 1${cent}`}`;
}

/**
 * A total shared out in proportion to `weights` (percents, shares — any positive numbers), to the cent and
 * adding up exactly: each gets their rounded-down part, and the leftover cents go to whoever was rounded
 * down most (the first of them on a tie).
 */
export function splitByWeights(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, w) => a + (w > 0 ? w : 0), 0);
  if (sum <= 0) return weights.map(() => 0);
  const totalCents = Math.round(total * 100);
  const exact = weights.map((w) => (w > 0 ? (totalCents * w) / sum : 0));
  const floors = exact.map((x) => Math.floor(x + 1e-9));
  let left = totalCents - floors.reduce((a, b) => a + b, 0);
  const order = exact.map((x, i) => ({ i, frac: x - floors[i] })).sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (const { i } of order) { if (left <= 0) break; if (weights[i] > 0) { floors[i] += 1; left -= 1; } }
  return floors.map((c) => c / 100);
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

/** "$ USD"; just the code when that is also its symbol. */
export const currencyLabel = (code: string) => (getCurrencySymbol(code) === code ? code : `${getCurrencySymbol(code)} ${code}`);

// The currency amounts are shown in when none is given: the one the account was set up with
// (the store keeps it current), so a bill that has no currency of its own reads in the user's.
let displayCurrency = 'USD';
export const setDisplayCurrency = (code: string) => { displayCurrency = code || 'USD'; };
export const getDisplayCurrency = () => displayCurrency;

export const fmt = (n: number, currency = displayCurrency) =>
  `${getCurrencySymbol(currency)}${withCommas(n.toFixed(2))}`;

/** `fmt` rounded to a whole amount, for the spending chart. */
export const fmtWhole = (n: number, currency = displayCurrency) =>
  `${getCurrencySymbol(currency)}${withCommas(String(Math.round(n)))}`;

// Thousands separators on the whole-number part. By hand so it reads the same on every device.
const withCommas = (digits: string) => digits.replace(/^(-?\d+)/, (whole) => whole.replace(/\B(?=(\d{3})+$)/g, ','));

/**
 * Strips a typed value down to digits and one decimal mark, for number-only fields (amounts, qty, %).
 * Either '.' or ',' is taken as the mark (some countries write one, some the other), the first one
 * typed wins, and no more than 2 digits follow it.
 */
export const sanitizeNumberInput = (text: string) => {
  const cleaned = text.replace(/[^0-9.,]/g, '');
  const at = cleaned.search(/[.,]/);
  if (at < 0) return cleaned;
  return `${cleaned.slice(0, at)}${cleaned[at]}${cleaned.slice(at + 1).replace(/[.,]/g, '').slice(0, 2)}`;
};

/** The number in a typed amount, whichever decimal mark it uses; NaN when there is none. */
export const parseAmount = (text: string) => parseFloat(text.replace(',', '.'));

export interface Settlement {
  from: string;
  to: string;
  amount: number;
  /** Everyone in it, when a side is a household (utils/households.ts); `from` / `to` is the rat it goes by. */
  fromAll?: string[];
  toAll?: string[];
}

type SettlementTab = { personAmounts?: Array<{ name: string; amount: number }>; paidByName?: string };

/**
 * How "who owes who" is worked out. Simplified (the default), everyone's overall balance is settled
 * in as few payments as possible, so nobody both pays and gets paid — which can route money through
 * someone they didn't directly share a bill with. Not simplified (a group's "Simplify debts" off),
 * each pair settles only what they shared, netted against each other: more payments, but every one
 * traces back to an expense the two were on together.
 */
// `households`: rats who share money settle as one, under the rat `payerFor` names (`me`, when they're in it).
export function calculateTripSettlement(tabs: SettlementTab[], { simplify = true, households, me }: { simplify?: boolean; households?: string[][]; me?: string | null } = {}): Settlement[] {
  if (households?.length) {
    const by = (name: string) => payerFor(households, me, name);
    const merged = tabs.map((t) => ({ paidByName: t.paidByName && by(t.paidByName), personAmounts: t.personAmounts?.map((a) => ({ ...a, name: by(a.name) })) }));
    return calculateTripSettlement(merged, { simplify }).map((d) => {
      const from = membersOf(households, me, d.from), to = membersOf(households, me, d.to);
      return { ...d, ...(from.length > 1 && { fromAll: from }), ...(to.length > 1 && { toAll: to }) };
    });
  }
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
  return simplify ? minimizePayments(pairs) : pairs;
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

export interface LedgerLine {
  /** The expense's record id, to open it; undefined for a settle-up payment. */
  id?: string;
  name: string;
  /** YYYY-MM-DD — the day the expense or payment counts toward. */
  date: string;
  /** When it was saved (ms) — orders lines within a day, the same as the expense list. */
  at: number;
  paidBy: string[];
  /** The whole bill; undefined for a settle-up payment. */
  total?: number;
  /** Their own portion of the expense (0 for a payment). */
  share: number;
  /** What they put toward the expense themselves (0 when someone else paid). */
  paid: number;
  /** Effect on their balance, signed: + adds to what they owe; − is them paying. */
  amount: number;
  payment?: boolean;
  /** On a household's statement: each of its rats' own part of the expense. */
  parts?: Array<{ name: string; amount: number }>;
  /** Who a settle-up payment went to. */
  paidTo?: string;
  /** The settle-up payment's id, to remove it; undefined for an expense. */
  paymentId?: string;
  /** A payment still waiting for the person paid to confirm it. */
  pending?: boolean;
  /** How a payment was made, when not through a pay app: cash, another way, or let go. */
  method?: 'cash' | 'other' | 'forgiven';
  /** A payment that settles one expense (a bill's own paid mark): that expense's record id and name, so the statement can show it under that line. */
  forId?: string;
  forName?: string;
}

// One person's statement, oldest first: each expense moves their balance by their share minus what
// they put toward it; payments they send knock it down and payments they receive add back — so the
// lines add up to exactly what they still owe overall.
export function personLedger(
  records: Array<SettlementTab & { id?: string; restaurantName?: string; total?: number; date: string; receiptDate?: string; payers?: Array<{ personId: string; amount: number }>; fullPeople?: Array<{ id: string; name: string }> }>,
  payments: Array<{ id?: string; from: string; to: string; amount: number; date: string; confirmed?: boolean; method?: 'cash' | 'other' | 'forgiven' }>,
  person: string,
  /** Everyone in their household, them included: one statement for all of it. */
  members: string[] = [person],
): LedgerLine[] {
  const theirs = (name?: string) => !!name && members.includes(name);
  const lines: LedgerLine[] = [];
  for (const r of records) {
    // Same per-payer split who owes who uses, so a multi-payer bill only counts each payer's part.
    const entries = toSettlementTabs([r]).filter((e) => e.paidByName);
    let share = 0;
    let paid = 0;
    for (const e of entries) {
      for (const pa of e.personAmounts ?? []) {
        if (theirs(pa.name)) share += pa.amount;
        if (theirs(e.paidByName)) paid += pa.amount;
      }
    }
    if (share < 0.005 && paid < 0.005) continue;
    lines.push({
      id: r.id,
      name: r.restaurantName || 'Expense',
      date: expenseISODate(r),
      at: new Date(r.date).getTime(),
      paidBy: [...new Set(entries.map((e) => e.paidByName!))],
      total: r.total,
      share,
      paid,
      amount: share - paid,
      ...(members.length > 1 && {
        parts: members.map((name) => ({ name, amount: entries.flatMap((e) => e.personAmounts ?? []).reduce((sum, a) => sum + (a.name === name ? a.amount : 0), 0) }))
          .filter((p) => p.amount > 0.005),
      }),
    });
  }
  for (const p of payments) {
    // Between two of the same household, nothing changes hands.
    if (theirs(p.from) === theirs(p.to)) continue;
    const sent = theirs(p.from);
    const forId = p.id?.match(/^billstatus:([^:]+):/)?.[1];
    lines.push({
      forId,
      forName: forId ? records.find((r) => r.id === forId)?.restaurantName || 'Expense' : undefined,
      // How the statement says it was settled, so "why is this zero?" answers itself.
      name: p.method === 'forgiven' ? 'Let go' : p.method === 'cash' ? 'Paid in cash' : p.method === 'other' ? 'Settled outside the app' : 'Settled',
      method: p.method,
      date: expenseISODate({ date: p.date }),
      at: new Date(p.date).getTime(),
      paidBy: [p.from],
      paidTo: p.to,
      share: 0,
      paid: 0,
      amount: sent ? -p.amount : p.amount,
      payment: true,
      paymentId: p.id,
      pending: p.confirmed === false,
    });
  }
  return lines.sort((a, b) => a.date.localeCompare(b.date) || a.at - b.at);
}

type ReceiptRecord = SettlementTab & {
  restaurantName?: string;
  receiptDate?: string;
  date?: string;
  payers?: Array<{ personId: string; amount: number }>;
  fullPeople?: Array<{ id: string; name: string }>;
};

// One person's receipt for the Rats tab: their share of each expense, what they paid, and who to pay.
export interface PersonReceipt {
  /** Everyone it's for, when it's a household's. */
  members?: string[];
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
  members: string[] = [person],
): PersonReceipt {
  const theirs = (name?: string) => !!name && members.includes(name);
  const shares: PersonReceipt['shares'] = [];
  const paid: PersonReceipt['paid'] = [];
  for (const r of records) {
    const label = r.restaurantName || 'Expense';
    const date = r.receiptDate || r.date;
    // Same per-payer split who owes who uses, so a multi-payer bill credits each payer their part.
    const entries = toSettlementTabs([r]).filter((e) => e.paidByName);
    const share = members.reduce((sum, m) => sum + (r.personAmounts?.find((a) => a.name === m)?.amount ?? 0), 0);
    if (share > 0.005) shares.push({ name: label, date, paidBy: entries.map((e) => e.paidByName!), amount: share });
    const fronted = entries
      .filter((e) => theirs(e.paidByName))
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
  const sent = totalBy(payments.filter((p) => theirs(p.from) && !theirs(p.to)).map((p) => ({ name: p.to, amount: p.amount })));
  const received = totalBy(payments.filter((p) => theirs(p.to) && !theirs(p.from)).map((p) => ({ name: p.from, amount: p.amount })));
  const sum = (list: Array<{ amount: number }>) => list.reduce((s, x) => s + x.amount, 0);

  return {
    ...(members.length > 1 && { members }),
    shares,
    shareTotal,
    paid,
    paidTotal,
    sent,
    received,
    toSend: settlements.filter((t) => theirs(t.from)),
    toReceive: settlements.filter((t) => theirs(t.to)),
    balance: paidTotal - shareTotal + sum(sent) - sum(received),
  };
}
