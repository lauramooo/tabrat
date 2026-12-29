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
export function TotalsRow({ label, amount, currency, credit, style, mono, chip }: {
  mono?: boolean;
  /** A word about the line beside its name: the receipt's own "On bill" (`onBill`, in its green), or a plain note. */
  chip?: { text: string; onBill?: boolean };
  label: string;
  amount: number;
  currency?: string;
  /** Money coming off the bill: shown in the success colour. */
  credit?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[s.row, style]}>
      <View style={s.labelGroup}>
        <Text style={[s.label, mono && s.monoMuted]} numberOfLines={1}>{label}</Text>
        {!!chip && (
          <View style={[s.chip, chip.onBill && s.chipBill]}>
            <Text style={[s.chipText, chip.onBill && s.chipTextBill]}>{chip.text}</Text>
          </View>
        )}
      </View>
      <Text style={[s.value, mono && s.monoMuted, credit && { color: C.successText }]}>
        {amount < -0.005 ? `−${fmt(-amount, currency)}` : fmt(amount, currency)}
      </Text>
    </View>
  );
}

/** What the block closes on. */
export function TotalsTotal({ label = 'Total', amount, currency, style, mono }: {
  label?: string; amount: number; currency?: string; style?: StyleProp<ViewStyle>; mono?: boolean;
}) {
  return (
    <View style={[s.totalRow, mono && { marginTop: 16 }, style]}>
      <Text style={[s.totalLabel, mono && s.monoTotal]}>{label}</Text>
      <Text style={[s.totalValue, mono && s.monoTotal]}>{amount < -0.005 ? `−${fmt(-amount, currency)}` : fmt(amount, currency)}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  // Breakdown rows on a receipt: regular weight and muted, so they sit back from the line items above.
  // Set like a line item's subtext on the receipt (`receiptLineStyles.sub`): same size, grey and weight.
  monoMuted: { ...Type.caption, fontFamily: 'DMMono_400Regular', color: C.textDim, textTransform: 'uppercase' },
  labelGroup: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  chip: { borderRadius: 999, backgroundColor: C.card, paddingHorizontal: 8, paddingVertical: 0 },
  chipText: { fontFamily: 'DMMono_400Regular', fontSize: 11, lineHeight: 18, color: C.textSub, textTransform: 'uppercase' },
  chipBill: { backgroundColor: C.successSoft, borderWidth: 1.5, borderColor: C.billBg },
  chipTextBill: { color: C.billFg, lineHeight: 15 },
  // DM Mono's heaviest cut, at the total's size.
  // A receipt's total is set like a line item: the name and the amount in the same 14px DM Mono.
  monoTotal: { fontFamily: 'DMMono_500Medium', fontSize: 14, lineHeight: 21, textTransform: 'uppercase' },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, paddingVertical: 2 },
  // Set exactly like the Items tab's bill breakdown: the name in the body weight, the figure like a line item's price.
  label: { ...Type.lineItem, color: C.text, flexShrink: 1 },
  value: { ...Type.cardTitle, color: C.text },
  // The word and the figure are one statement, so they're set in one type and sat on one line —
  // bottom-aligned rather than centred, which at this size is what puts them on a shared baseline
  // instead of leaving "Total" floating in the middle of the number beside it.
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', gap: 8, marginTop: 6 },
  totalLabel: { ...Type.h1, color: C.text },
  totalValue: { ...Type.h1, color: C.text },
});
