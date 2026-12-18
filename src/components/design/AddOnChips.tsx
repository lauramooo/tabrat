import { StyleSheet, View } from 'react-native';
import { C } from '@/constants/colors';
import { Radius, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import type { ReceiptItem } from '@/types';
import { fmt } from '@/utils/calculator';
import { extrasTotal } from '@/utils/items';
import { Text } from './Text';

/** What an item costs on its own, before its add-ons — the figure shown at the right of the line, with the add-ons' "+$" in a chip under it. */
export const baseItemPrice = (item: ReceiptItem) => Math.round((item.price - extrasTotal(item)) * 100) / 100;

/** What the add-ons added to the price, "+$3.00" in a blue chip like the add-ons' — set under the item's own amount. Nothing when they were free. */
export function AddOnAmount({ item }: { item: ReceiptItem }) {
  const total = extrasTotal(item);
  if (total < 0.005) return null;
  return (
    <View style={s.blue}>
      <Text style={s.blueText}>+{fmt(total)}</Text>
    </View>
  );
}

/** ×2 beside an item's name: the add-on chips' shape, in pink. */
export function QtyChip({ n }: { n: number }) {
  if (n < 2) return null;
  return (
    <View style={s.pink}>
      <Text style={s.pinkText}>×{n}</Text>
    </View>
  );
}

const chip = { borderRadius: Radius.pill, borderWidth: 1.5, paddingHorizontal: Spacing.sm, flexShrink: 0 } as const;

const s = StyleSheet.create({
  blue: { ...chip, backgroundColor: C.blueSoft, borderColor: C.homeBg },
  blueText: { ...Type.caption, color: C.homeFg },
  pink: { ...chip, backgroundColor: C.oweSoft, borderColor: C.tripBg },
  pinkText: { ...Type.caption, color: C.oweFg },
});
