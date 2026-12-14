import { useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { PressBtn } from '@/components/PressBtn';
import { COIN_RAT, CoinRatArt, RAT_PEEK, RatPeekBodyArt } from '@/components/FigmaIcons';
import { Button, Card, Chevron } from '@/components/design';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Radius, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { fmt } from '@/utils/calculator';
import { selectionHaptic } from '@/utils/haptics';

// TEMPORARY, for testing: every balance card shows even at zero, with two small dots above its
// right end to switch between what it looks like owed and owing. Set to false to show a card
// only when something is owed or due.
export const PREVIEW_BALANCE_SIDES = true;

// Home's card, a little shorter than the group cards under it; a trip or home page's is the compact
// one, under its tabs.
const HEIGHT = 150;
const COMPACT_HEIGHT = 68;
// The welcome screen's rat, peeking in from the card's right edge. On Home he's as wide as the card
// is tall (the card's height × RAT_PER_HEIGHT), his ear just under its top and the card's bottom
// edge cutting through his paw and the receipt's end.
const RAT_PER_HEIGHT = 1;
const RAT_DROP = 36;
// The compact card has the rat holding up two coins instead, peeking up from its bottom edge at the
// right end. He's drawn at Home's rat's scale (the two drawings' heads match at the same scale), so
// he's the same size on both cards — the card's top cuts off the tops of his coins.

export type BalanceSide = 'owed' | 'owe';

const SIDES = {
  owed: { label: "You're owed", action: 'Send reminder', bg: C.billBg, fg: C.billFg, rats: 'from' },
  owe: { label: 'You owe', action: 'Settle up', bg: C.tripBg, fg: C.tripFg, rats: 'to' },
} as const;

/**
 * Where the user stands, with the welcome screen's rat reading the receipt: what they're owed
 * (green) or owe (pink), and from or to how many rats: the amount first, with what it is in small
 * print under it. On Home it's full size and has a button for the reminder or settle-up pop-up;
 * `compact` is the trip and home pages' shorter one, with no button: tapping the card itself opens it.
 */
export function BalanceCard({ side, amount, currency, rats = 0, onPress, compact }: {
  side: BalanceSide; amount: number; currency: string; rats?: number;
  onPress?: () => void; compact?: boolean;
}) {
  const { width } = useWindowDimensions();
  const height = compact ? COMPACT_HEIGHT : HEIGHT;
  // Never wider than half a phone-width card, so the text keeps its room.
  const ratW = Math.min(HEIGHT * RAT_PER_HEIGHT, (width - Spacing.screen * 2) * 0.5);
  const coinRatW = ratW * COIN_RAT.w / RAT_PEEK.w;
  const { label, action, bg, fg } = SIDES[side];
  const ratsText = `${SIDES[side].rats} ${rats} ${rats === 1 ? 'rat' : 'rats'}`;

  return (
    <Card row={false} padding={compact ? Spacing.md : Spacing.lg} radius={Radius.lg} strokeOver pressBorderColor={fg}
      onPress={compact && onPress ? () => { selectionHaptic(); onPress(); } : undefined}
      style={[s.card, { height, backgroundColor: bg }]}>
      {compact ? (
        <View pointerEvents="none" style={s.coinRat}>
          <CoinRatArt width={coinRatW} color={C.text} fillColor={C.card} coinColor={C.yellow} eyeColor={C.white} />
        </View>
      ) : (
        <View pointerEvents="none" style={[s.rat, { bottom: -RAT_DROP }]}>
          <RatPeekBodyArt width={ratW} color={C.text} fillColor={C.card} paperColor={C.yellow} eyeColor={C.white} />
        </View>
      )}
      {compact ? (
        <View style={[s.text, { maxWidth: width - Spacing.screen * 2 - coinRatW - Spacing.md * 2 }]}>
          <Text style={s.amountCompact} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
            {fmt(amount, currency)}
          </Text>
          <Text style={[s.meta, { color: fg }]} numberOfLines={1}>{label} {ratsText}</Text>
        </View>
      ) : (
        // As the group pages' card: the amount, then what it is in small print under it.
        <View style={s.text}>
          <Text style={s.amount} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
            {fmt(amount, currency)}
          </Text>
          <Text style={[s.meta, { color: fg }]} numberOfLines={1}>{label} {ratsText}</Text>
        </View>
      )}
      {!compact && onPress && (
        <Button variant="black" size="small" iconRight label={action} style={s.button}
          onPress={() => { selectionHaptic(); onPress(); }}
          icon={(pressed: boolean) => <Chevron direction="right" onDark pressed={pressed} />} />
      )}
    </Card>
  );
}

/**
 * The testing preview (see PREVIEW_BALANCE_SIDES): which side the card shows, and the dots that
 * switch it. Put `dots` just above the card, in a column with it.
 */
export function useBalancePreview() {
  const [side, setSide] = useState<BalanceSide>('owed');
  const dots = PREVIEW_BALANCE_SIDES ? (
    <PressBtn style={s.dots} noShadow hitSlop={12} accessibilityLabel="Switch balance card"
      onPress={() => { selectionHaptic(); setSide((p) => (p === 'owed' ? 'owe' : 'owed')); }}>
      {(['owed', 'owe'] as const).map((key) => <View key={key} style={[s.dot, side === key && s.dotOn]} />)}
    </PressBtn>
  ) : null;
  return { side, dots };
}

const s = StyleSheet.create({
  // Cut off at its rounded edges (the group cards' corners), so the rat runs off them.
  card: { justifyContent: 'center', overflow: 'hidden' },
  rat: { position: 'absolute', right: 0 },
  coinRat: { position: 'absolute', right: 0, bottom: 0 },
  // Kept clear of the rat.
  text: { maxWidth: '58%' },
  // Home's card styles: the greeting's size for the amount, with a tight line box so it sits close to the lines around
  // it (the compact one is the group cards' amount) …
  amount: { ...Type.display, color: C.text, lineHeight: 42 },
  amountCompact: { ...Type.h3, color: C.text, lineHeight: 24 },
  // … and the small print.
  meta: { ...Type.caption },
  button: { alignSelf: 'flex-start', marginTop: Spacing.md },
  // The testing toggle: two small dots above the card's right end, outside it so the card keeps its size.
  dots: { alignSelf: 'flex-end', flexDirection: 'row', gap: Spacing.xs, marginRight: Spacing.md, marginBottom: Spacing.xs },
  dot: { width: 5, height: 5, borderRadius: 3, backgroundColor: C.textDim, opacity: 0.5 },
  dotOn: { backgroundColor: C.text, opacity: 1 },
});
