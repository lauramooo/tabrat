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
export function BalanceChip({ balance, currency, style, label, mono }: { balance: number; currency?: string; style?: StyleProp<ViewStyle>; /** DM Mono capitals, for a chip on a receipt. */ mono?: boolean; /** In place of the owes / is owed words, tinted the same by `balance`. */ label?: string; }) {
  const tone = balance > 0.005 ? { bg: C.successSoft, color: C.success }
    : balance < -0.005 ? { bg: C.oweSoft, color: C.oweFg }
    : { bg: C.card, color: C.textSub };
  return (
    <View style={[s.chip, { backgroundColor: tone.bg }, style]}>
      <Text style={[s.text, { color: tone.color }, mono && s.mono]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
        {label ?? balanceChipLabel(balance, currency)}
      </Text>
    </View>
  );
}

/**
 * A word in a pill, said about the row it's on: plain (a quiet note), `bill` (said by the receipt: a bill's "On bill",
 * in the bill's own colour) or `yellow` (Payment apps' Preferred). The coloured ones carry a stroke of their tone.
 */
export function TagChip({ label, tone = 'plain', style }: { label: string; tone?: 'plain' | 'bill' | 'yellow'; style?: StyleProp<ViewStyle> }) {
  const t = TAG_TONES[tone];
  return (
    <View style={[s.chip, { backgroundColor: t.bg }, t.border && { borderWidth: 1.5, borderColor: t.border, paddingVertical: 0 }, style]}>
      <Text style={[s.text, { color: t.color }]} numberOfLines={1}>{label}</Text>
    </View>
  );
}
const TAG_TONES = {
  plain: { bg: C.card, color: C.textSub, border: undefined },
  bill: { bg: C.successSoft, color: C.billFg, border: C.billBg },
  yellow: { bg: C.yellowSoft, color: C.text, border: C.yellow },
} as const;

/** A tab that was started and never finished (nobody's said who paid): in place of an amount, since there's nothing to owe yet. */
export function DraftChip({ style }: { style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[s.chip, { backgroundColor: C.blueSoft, borderWidth: 1, borderColor: C.homeBg }, style]}>
      <Text style={[s.text, { color: C.homeFg }]} numberOfLines={1}>Draft</Text>
    </View>
  );
}

const s = StyleSheet.create({
  chip: { maxWidth: '100%', borderRadius: Radius.pill, paddingHorizontal: Spacing.sm, paddingVertical: 2 },
  text: { ...Type.caption },
  mono: { fontFamily: 'DMMono_400Regular', textTransform: 'uppercase' },
});
