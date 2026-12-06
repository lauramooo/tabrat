import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';

import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import type { ExtraCharge } from '@/types';
import { cardCharge, fmt, paymentMethodOf } from '@/utils/calculator';
import { lightHaptic } from '@/utils/haptics';
import { Button } from './Button';
import { FieldLabel } from './SectionLabel';
import { Text } from './Text';

/**
 * Cash or card, on a bill whose receipt printed a separate total for each. Picking card counts
 * the surcharge between the two printed totals, so the bill — and everyone's share of it — adds
 * up to the figure they'll actually be charged. Nothing shows on a bill without one.
 *
 * Shown on both the Review step and the Split step, since that choice often isn't made until the
 * card is already out.
 */
export function PaymentMethodChooser({ charges, baseTotal, currency, onChange, style }: {
  charges: ExtraCharge[];
  /** The bill total paying cash — i.e. with the card surcharge left out. */
  baseTotal: number;
  currency?: string;
  onChange: (method: 'cash' | 'card') => void;
  style?: StyleProp<ViewStyle>;
}) {
  const card = cardCharge(charges);
  if (!card) return null;
  const method = paymentMethodOf(charges);
  const pick = (m: 'cash' | 'card') => { lightHaptic(); onChange(m); };

  return (
    <View style={style}>
      <FieldLabel>Paying with</FieldLabel>
      <View style={s.row}>
        <Button variant="filter" size="small" active={method === 'cash'} label={`Cash · ${fmt(baseTotal, currency)}`}
          onPress={() => pick('cash')} />
        <Button variant="filter" size="small" active={method === 'card'} label={`Card · ${fmt(baseTotal + card.amount, currency)}`}
          onPress={() => pick('card')} />
      </View>
      <Text style={s.note}>
        {method === 'card'
          ? `${card.name} of ${fmt(card.amount, currency)} added, split like the rest of the bill.`
          : `This receipt charges ${fmt(card.amount, currency)} more to pay by card.`}
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  note: { ...Type.caption, color: C.textSub, marginTop: 6 },
});
