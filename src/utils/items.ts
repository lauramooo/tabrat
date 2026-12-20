import type { ParsedReceipt, ReceiptItem } from '@/types';
import { fmt } from '@/utils/calculator';

const cents = (n: number) => Math.round(n * 100);
const money = (n: number) => cents(n) / 100;

export const extrasTotal = (item: ReceiptItem) => (item.extras ?? []).reduce((s, e) => s + (Number(e.price) || 0), 0);

// The grey details line shown under an item everywhere it's listed: the receipt's own
// modifiers, then anything the user added to it.
export function itemDetailLabels(item: ReceiptItem): string[] {
  return [
    ...itemNotes(item),
    ...(item.extras ?? []).map(extraLabel),
  ];
}

/** The words under an item's name that aren't add-ons: what the user described it as, then what the receipt printed under it. */
export function itemNotes(item: ReceiptItem): string[] {
  return [
    ...(item.description?.trim() ? [item.description.trim()] : []),
    ...(item.modifiers ?? []),
  ];
}

const extraName = (e: ReceiptItem) => (e.quantity > 1 ? `${e.quantity}× ${e.name}` : e.name);

/**
 * The grey line under an item's name: the add-ons that cost something first — they're what the blue
 * chip beside them is the price of, so they mustn't be the part cut off when the line runs long —
 * then its notes and its free add-ons. What the add-ons cost is the chip, not here.
 */
export const itemNoteLine = (item: ReceiptItem) => {
  const extras = item.extras ?? [];
  const charged = (e: ReceiptItem) => Math.abs(e.price) > 0.005;
  return [...extras.filter(charged).map(extraName), ...itemNotes(item), ...extras.filter((e) => !charged(e)).map(extraName)].join(', ');
};

/** One thing added to an item, with what it added to the price — "extra egg +$2.50" — so a combined total can be read back. */
export function extraLabel(e: ReceiptItem): string {
  return e.price > 0.005 ? `${extraName(e)} +${fmt(e.price)}` : extraName(e);
}

/** An amount shared out to the cent: every part the same, the odd cents going one each to the first parts. */
export function shareOut(amount: number, parts: number): number[] {
  const total = cents(amount);
  const each = Math.trunc(total / parts);
  const odd = total - each * parts;
  return Array.from({ length: parts }, (_, i) => (each + (i < Math.abs(odd) ? Math.sign(odd) : 0)) / 100);
}

/** How many separate units a line can be handed out as: its quantity when that's a whole number over 1, otherwise 1 (1.5 lb of brisket is one thing). */
export const unitCount = (item: ReceiptItem) => (Number.isInteger(item.quantity) && item.quantity > 1 ? item.quantity : 1);

/**
 * A line bought more than once, as its units: "2 Burger 28.00, add bacon 4.00" is two burgers at 14.00,
 * each carrying 2.00 of the bacon. Everything is shared to the cent, so the units add back up to the
 * line exactly, and the add-ons are spread evenly — a receipt doesn't say which unit had what, and
 * loading them all on the first made one person's burger dearer than the other's for no reason.
 * `newId` names the copies (the store's own ids when they're kept; the default is only for showing them).
 */
export function splitIntoUnits(item: ReceiptItem, newId: (unit: number, extra?: number) => string = (u, e) => `${item.id}:${u}${e === undefined ? '' : `:${e}`}`): ReceiptItem[] {
  const n = unitCount(item);
  if (n === 1) return [item];
  const extras = item.extras ?? [];
  const base = shareOut(item.price - extrasTotal(item), n);
  const perExtra = extras.map((e) => shareOut(e.price, n));
  return Array.from({ length: n }, (_, u) => {
    const mine = extras.map((e, k) => ({ ...e, id: newId(u, k), price: perExtra[k][u] }));
    return {
      ...item,
      id: newId(u),
      quantity: 1,
      price: money(base[u] + mine.reduce((s, e) => s + e.price, 0)),
      assignedTo: [],
      extras: mine.length ? mine : undefined,
    };
  });
}

/** Lines that are the same thing: one name, the same notes and add-ons, and a whole number of each, a unit within a cent of the other's. */
function alike(a: ReceiptItem, b: ReceiptItem): boolean {
  const whole = (i: ReceiptItem) => Number.isInteger(i.quantity) && i.quantity >= 1;
  const words = (i: ReceiptItem) => JSON.stringify([i.name.trim().toLowerCase(), itemNotes(i), (i.extras ?? []).map((e) => extraName(e).toLowerCase())]);
  const unit = (i: ReceiptItem) => i.price / unitCount(i);
  return whole(a) && whole(b) && words(a) === words(b) && Math.abs(unit(a) - unit(b)) <= 0.011;
}

/**
 * Lines that are the same thing, one after another, as one line — what `splitIntoUnits` took apart, put
 * back: "2 Burger 28.00, add bacon 4.00" from two burgers at 14.00 with 2.00 of bacon each. It keeps the
 * first line's id. Who had it carries over only when every unit was had by the same people.
 */
export function joinUnits(lines: ReceiptItem[]): ReceiptItem {
  const [first] = lines;
  if (lines.length < 2) return first;
  const sameExtras = lines.every((l) => (l.extras ?? []).length === (first.extras ?? []).length);
  const extras = sameExtras
    ? (first.extras ?? []).map((e, k) => ({ ...e, price: money(lines.reduce((sum, l) => sum + (l.extras![k].price || 0), 0)) }))
    : lines.flatMap((l) => l.extras ?? []);
  const who = JSON.stringify([...first.assignedTo].sort());
  return {
    ...first,
    quantity: lines.reduce((sum, l) => sum + unitCount(l), 0),
    price: money(lines.reduce((sum, l) => sum + l.price, 0)),
    assignedTo: lines.every((l) => JSON.stringify([...l.assignedTo].sort()) === who) ? first.assignedTo : [],
    extras: extras.length ? extras : undefined,
  };
}

/**
 * A bill's lines as the receipt prints them: the same thing had several times, one after another, is one
 * line with how many — however the bill holds them (Assign hands a line out a unit at a time and stores a
 * line per unit). Each comes with the ids of the lines it stands for.
 */
export function groupAlike(items: ReceiptItem[]): { item: ReceiptItem; ids: string[] }[] {
  const runs: ReceiptItem[][] = [];
  for (const item of items) {
    const run = runs[runs.length - 1];
    if (run && alike(run[0], item)) run.push(item);
    else runs.push([item]);
  }
  return runs.map((run) => ({ item: joinUnits(run), ids: run.map((i) => i.id) }));
}

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

/**
 * A rat's items as their receipt lists them. Units of the same thing shared by the same rats are one
 * line, and what's shown is how much of it is theirs: three chickens shared three ways is one chicken
 * (no ×3, no ÷3), two margaritas had alone is ×2, a dessert shared three ways is ÷3, and two of
 * something shared four ways is ÷2. The ÷n only shows when a single thing was shared.
 * Alike goes by the words, not the add-ons' prices: a line split into units hands its odd cents to
 * the first units, so one unit's "+$1.34" and the next's "+$1.33" are still the same add-on.
 */
export function personLines(shares: { item: ReceiptItem; share: number }[]): { key: string; item: ReceiptItem; qty: number; divide: number; amount: number }[] {
  const groups = new Map<string, { item: ReceiptItem; share: number }[]>();
  for (const s of shares) {
    const i = s.item;
    const like = JSON.stringify([i.name.trim().toLowerCase(), itemNotes(i), (i.extras ?? []).map((e) => extraName(e).toLowerCase()), [...i.assignedTo].sort()]);
    groups.set(like, [...(groups.get(like) ?? []), s]);
  }
  return [...groups.values()].map((group) => {
    const item = joinUnits(group.map((g) => g.item));
    const units = group.reduce((sum, g) => sum + unitCount(g.item), 0);
    const ways = Math.max(group[0].item.assignedTo.length, 1);
    const g = gcd(units, ways);
    return { key: group[0].item.id, item, qty: units / g, divide: ways / g, amount: money(group.reduce((sum, x) => sum + x.share, 0)) };
  });
}

type ScannedItem = ParsedReceipt['items'][number];

/** A number however it was sent: 2.5, "2.50", "$2.50", "1,234.50". Not a number at all comes back as 0. */
const amountOf = (v: unknown): number => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v !== 'string') return 0;
  const n = Number(v.replace(/[^0-9.\-]/g, ''));
  return Number.isFinite(n) ? n : 0;
};
const textOf = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');

/**
 * One scanned line made safe to show and add up, whatever came back for it.
 *
 * A scan is another program's answer, and every screen after this one trusts it: a price sent as text
 * crashed the row, a blank note printed as a stray comma, an add-on dearer than its dish showed the
 * dish at a negative price, and a discount sent as an add-on quietly raised the price shown. So here,
 * once: amounts become numbers; notes are trimmed and blank ones dropped (repeats are kept — "add
 * chicken" printed twice is two of them); an add-on with no name is dropped; a free one is a note; one
 * with a minus is a note saying what it took off, since the line's price already has it; and when the
 * add-ons come to more than the line itself, the line was sent without them and they're added on.
 */
export function cleanScannedItem(raw: ScannedItem): ScannedItem {
  const r = (raw ?? {}) as Record<string, unknown>;
  let price = money(amountOf(r.price));
  const q = amountOf(r.quantity);
  const notes = (Array.isArray(r.modifiers) ? r.modifiers : []).map(textOf).filter(Boolean);
  const addOns: { name: string; price: number }[] = [];
  for (const a of Array.isArray(r.addOns) ? (r.addOns as Record<string, unknown>[]) : []) {
    const name = textOf(a?.name);
    const p = money(amountOf(a?.price));
    if (!name) continue;
    if (Math.abs(p) < 0.005) notes.push(name);
    else if (p < 0) notes.push(`${name} −${fmt(-p)}`);
    else addOns.push({ name, price: p });
  }
  const added = money(addOns.reduce((s, a) => s + a.price, 0));
  if (added > price + 0.005) price = money(price + added);
  // A weight or a measure ("1.5 lb") isn't a number of things to hand round: it stays one line, with the measure kept as a note.
  const whole = Number.isInteger(q) && q >= 1;
  if (!whole && q > 0) notes.unshift(`Qty ${q}`);
  return {
    name: textOf(r.name) || 'Item',
    price,
    quantity: whole ? q : 1,
    ...(notes.length ? { modifiers: notes } : {}),
    ...(addOns.length ? { addOns } : {}),
  };
}
