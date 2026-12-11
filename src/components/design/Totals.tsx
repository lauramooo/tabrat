import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';

import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { fmt } from '@/utils/calculator';
import { Text } from './Text';

/**
 * The totals-and-charges block: every amount on a bill that isn't a line item — tax, tip, a
 * service or card charge, a gift — as a grey label with its amount on the right, and the closing
 * total in black under them.
 *
 * One component for the lot, because the same block is read in two places that have to agree: the
 * Items tab of a bill, and the bottom of every receipt (a rat's own, the whole bill's, a trip or
 * home's). Styling either on its own is what let them drift apart.
 */

/** One line of the block. A negative `amount` — a discount, or being treated — reads as a minus. */
export function TotalsRow({ label, amount, currency, credit, style }: {
  label: string;
  amount: number;
  currency?: string;
  /** Money coming off the bill: shown in the success colour. */
  credit?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[s.row, style]}>
      <Text style={s.label} numberOfLines={1}>{label}</Text>
      <Text style={[s.value, credit && { color: C.success }]}>
        {amount < -0.005 ? `−${fmt(-amount, currency)}` : fmt(amount, currency)}
      </Text>
    </View>
  );
}

/** What the block closes on. */
export function TotalsTotal({ label = 'Total', amount, currency, style }: {
  label?: string; amount: number; currency?: string; style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[s.totalRow, style]}>
      <Text style={s.totalLabel}>{label}</Text>
      <Text style={s.totalValue}>{fmt(amount, currency)}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, paddingVertical: 2 },
  label: { ...Type.cardDesc, color: C.textSub, flexShrink: 1 },
  value: { ...Type.pillLabel, color: C.text },
  // The word and the figure are one statement, so they're set in one type and sat on one line —
  // bottom-aligned rather than centred, which at this size is what puts them on a shared baseline
  // instead of leaving "Total" floating in the middle of the number beside it.
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', gap: 8, marginTop: 6 },
  totalLabel: { ...Type.h1, color: C.text },
  totalValue: { ...Type.h1, color: C.text },
});
