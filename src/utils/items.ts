import type { ReceiptItem } from '@/types';
import { fmt } from '@/utils/calculator';

export const extrasTotal = (item: ReceiptItem) => (item.extras ?? []).reduce((s, e) => s + e.price, 0);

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

/** The grey line under an item's name: its notes and the names of its add-ons, all alike. What the add-ons cost is the chip by its price, not here. */
export const itemNoteLine = (item: ReceiptItem) =>
  [...itemNotes(item), ...(item.extras ?? []).map((e) => (e.quantity > 1 ? `${e.quantity}× ${e.name}` : e.name))].join(', ');

/** One thing added to an item, with what it added to the price — "extra egg +$2.50" — so a combined total can be read back. */
export function extraLabel(e: ReceiptItem): string {
  const name = e.quantity > 1 ? `${e.quantity}× ${e.name}` : e.name;
  return e.price > 0.005 ? `${name} +${fmt(e.price)}` : name;
}
