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
