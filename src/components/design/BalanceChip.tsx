import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';

import { C } from '@/constants/colors';
import { Radius, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { fmt } from '@/utils/calculator';
import { Text } from './Text';

/** Where a rat stands, in words. `balance` > 0 they're owed; < 0 they owe. */
export function balanceChipLabel(balance: number, currency?: string) {
  if (balance > 0.005) return `Is owed ${fmt(balance, currency)}`;
  if (balance < -0.005) return `Owes ${fmt(-balance, currency)}`;
  return 'Settled';
}

/** The owes / is owed / settled pill — one version for the Rats section and the receipts it shares. */
export function BalanceChip({ balance, currency, style }: { balance: number; currency?: string; style?: StyleProp<ViewStyle> }) {
  const tone = balance > 0.005 ? { bg: C.successSoft, color: C.success }
    : balance < -0.005 ? { bg: C.errorSoft, color: C.errorFg }
    : { bg: C.card, color: C.textSub };
  return (
    <View style={[s.chip, { backgroundColor: tone.bg }, style]}>
      <Text style={[s.text, { color: tone.color }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
        {balanceChipLabel(balance, currency)}
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  chip: { maxWidth: '100%', borderRadius: Radius.pill, paddingHorizontal: Spacing.sm, paddingVertical: 2 },
  text: { ...Type.caption },
});
