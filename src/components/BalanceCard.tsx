import { useState } from 'react';
import { Pressable, type StyleProp, StyleSheet, type TextStyle, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { AvatarStrip } from '@/components/AvatarStrip';
import { COIN_RAT, CoinRatArt, RAT_PEEK, RatPeekBodyArt } from '@/components/FigmaIcons';
import { Button, Card } from '@/components/design';
import { WALLET_INSET, WALLET_LIFT, WALLET_MOVE } from '@/components/design/WalletStack';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Radius, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { fmt } from '@/utils/calculator';
import { lightHaptic, selectionHaptic } from '@/utils/haptics';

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

// Home's two cards when money's open both ways: how much of the one behind shows above the one in front.
const STACK_PEEK = 52;

const SIDES = {
  owed: { label: "You're owed", bg: C.billBg, fg: C.billFg, rats: 'from' },
  owe: { label: 'You owe', bg: C.tripBg, fg: C.tripFg, rats: 'to' },
} as const;

/** A balance card's colour: green for what you're owed, pink for what you owe (the Settle up sheet's slide to settle too). */
export const balanceBg = (side: BalanceSide) => SIDES[side].bg;

/**
 * Where the user stands, with the welcome screen's rat reading the receipt: what they're owed
 * (green) or owe (pink), and from or to how many rats: the amount first, with what it is in small
 * print under it. Tapping anywhere on the card opens what it's for; on Home it's full size and also shows a
 * button saying what that is (`compact`, the trip and home pages' shorter one, has no button).
 */
/** Home's line for it, as words (what a screen reader says): "2 rats owe you", "You owe 1 rat". */
function ratsLine(side: BalanceSide, rats: number) {
  const n = `${rats} ${rats === 1 ? 'rat' : 'rats'}`;
  return side === 'owed' ? `${n} ${rats === 1 ? 'owes' : 'owe'} you` : `You owe ${n}`;
}

// How much of Home's card the words take, clear of the rat.
const WORDS_SHARE = 0.58;

/**
 * The amount's size, a step down when it's too long for its room. Worked out here rather than with
 * `adjustsFontSizeToFit`: on iOS that also has to fit the text's height, which a set lineHeight doesn't let it do
 * when the box comes out a hair short, and then it ignores minimumFontScale and drops to 4pt.
 * A wide figure in Poppins Black is about 0.7 of its size; never under 60% of the size.
 */
function fitAmount(text: string, style: { fontSize: number; lineHeight: number }, room: number) {
  const scale = Math.max(0.6, Math.min(1, room / (text.length * style.fontSize * 0.7)));
  return scale < 1 ? { fontSize: Math.floor(style.fontSize * scale), lineHeight: Math.ceil(style.lineHeight * scale) } : null;
}

// The rats' bubbles in that line, about as tall as its words.
const LINE_BUBBLE = 24;

/** Home's line as it's drawn: the rats' own bubbles in place of the count — [bubbles] owe you, You owe [bubbles]. */
function RatsLine({ side, names, rats, bg, style }: { side: BalanceSide; names: string[]; rats: number; bg: string; style: StyleProp<TextStyle> }) {
  if (!names.length) return <Text style={style} numberOfLines={1}>{ratsLine(side, rats)}</Text>;
  const bubbles = <AvatarStrip names={names} colorOrder={names} size={LINE_BUBBLE} max={4} align="left" ringColor={bg} avoid={bg} />;
  return (
    <View style={s.ratsLine} accessible accessibilityLabel={ratsLine(side, names.length)}>
      {side === 'owed' ? (
        <>{bubbles}<Text style={style} numberOfLines={1}>{names.length === 1 ? 'owes you' : 'owe you'}</Text></>
      ) : (
        <><Text style={style} numberOfLines={1}>You owe</Text>{bubbles}</>
      )}
    </View>
  );
}

/**
 * Home's two cards when you're owed and owe too, stacked as Wallet stacks its passes: the one behind shows its top
 * strip (what it is, and the amount) above the one in front; tapping it brings it to the front, every card gliding
 * to its place, and the other goes behind.
 */
export function BalanceStack({ cards, currency }: {
  cards: (Pick<BalanceCardProps, 'action' | 'note' | 'names'> & { side: BalanceSide; amount: number; rats: number; onPress: () => void })[]; currency: string;
}) {
  const [front, setFront] = useState(cards[cards.length - 1]?.side);
  const ordered = [...cards.filter((c) => c.side !== front), ...cards.filter((c) => c.side === front)];
  return (
    <View>
      {ordered.map((c, i) => {
        const { bg, fg } = SIDES[c.side];
        return (
          <Animated.View key={c.side} layout={WALLET_MOVE} style={[i > 0 && { marginTop: STACK_PEEK - HEIGHT }, { marginHorizontal: WALLET_INSET * (ordered.length - 1 - i), zIndex: i }, i > 0 && WALLET_LIFT, s.stacked]}>
            {c.side === front ? (
              <BalanceCard {...c} currency={currency} />
            ) : (
              <Pressable accessibilityRole="button" accessibilityLabel={`${ratsLine(c.side, c.rats)} ${fmt(c.amount, currency)}`}
                onPress={() => { lightHaptic(); setFront(c.side); }}
                style={({ pressed }) => [s.behind, { backgroundColor: bg }, pressed && { borderColor: fg }]}>
                <RatsLine side={c.side} names={c.names ?? []} rats={c.rats} bg={bg} style={s.behindLabel} />
                <Text style={s.behindAmount} numberOfLines={1}>{fmt(c.amount, currency)}</Text>
              </Pressable>
            )}
          </Animated.View>
        );
      })}
    </View>
  );
}

type BalanceCardProps = {
  side: BalanceSide; amount: number; currency: string; rats?: number;
  /** Home's: who's on the other end, drawn as their bubbles in its line. */
  names?: string[];
  /** One rat's name in place of the count (a rat's page): "You're owed from Sam". */
  who?: string;
  /** Tapping the card itself. */
  onPress?: () => void; compact?: boolean;
  /** Home's button on it (Nudge, Settle up), which does its own thing rather than what the card does. */
  action?: { label: string; icon?: React.ReactNode; onPress: () => void };
  /** A line beside the button (when the last nudge went, and when the next can). */
  note?: string;
};

export function BalanceCard({ side, amount, currency, rats = 0, names = [], who, onPress, compact, action, note }: BalanceCardProps) {
  const { width } = useWindowDimensions();
  const height = compact ? COMPACT_HEIGHT : HEIGHT;
  // Never wider than half a phone-width card, so the text keeps its room.
  const ratW = Math.min(HEIGHT * RAT_PER_HEIGHT, (width - Spacing.screen * 2) * 0.5);
  const coinRatW = ratW * COIN_RAT.w / RAT_PEEK.w;
  const { label, bg, fg } = SIDES[side];
  const ratsText = `${SIDES[side].rats} ${who ?? `${rats} ${rats === 1 ? 'rat' : 'rats'}`}`;
  const compactRoom = width - Spacing.screen * 2 - coinRatW - Spacing.md * 2;
  const press = onPress ? () => { selectionHaptic(); onPress(); } : undefined;

  if (compact) {
    return (
      <Card row={false} padding={Spacing.md} radius={Radius.lg} strokeOver pressBorderColor={fg} onPress={press}
        style={[s.card, { height, backgroundColor: bg }]}>
        <View pointerEvents="none" style={s.coinRat}>
          <CoinRatArt width={coinRatW} color={C.text} fillColor={C.card} coinColor={C.yellow} eyeColor={C.white} />
        </View>
        <View style={[s.text, { maxWidth: compactRoom }]}>
          <View style={s.amountRow}>
            <Text style={[s.amountCompact, fitAmount(fmt(amount, currency), s.amountCompact, compactRoom)]} numberOfLines={1}>
              {fmt(amount, currency)}
            </Text>
          </View>
          <Text style={[s.meta, { color: fg }]} numberOfLines={1}>{label} {ratsText}</Text>
        </View>
      </Card>
    );
  }

  // Home's: the card's own press is a layer behind everything rather than round it, so its button takes its own
  // taps (a button inside a pressable card loses them to it); the words and the rat let taps through to it.
  return (
    // At least its usual height, taller when a nudge line under the button needs the room — never squeezing the amount.
    <View style={[s.card, s.full, { minHeight: height, backgroundColor: bg }]}>
      <Card row={false} radius={Radius.lg} strokeOver pressBorderColor={fg} onPress={press}
        style={[StyleSheet.absoluteFill, { backgroundColor: bg }]}>{null}</Card>
      <View pointerEvents="none" style={[s.rat, { bottom: -RAT_DROP }]}>
        <RatPeekBodyArt width={ratW} color={C.text} fillColor={C.card} paperColor={C.yellow} eyeColor={C.white} />
      </View>
      {/* What it is ("You owe 1 rat"), then the amount, big. */}
      <View style={s.words} pointerEvents="none">
        <RatsLine side={side} names={names} rats={rats} bg={bg} style={s.lead} />
        <Text style={[s.amount, fitAmount(fmt(amount, currency), s.amount, (width - Spacing.screen * 2 - Spacing.lg * 2) * WORDS_SHARE)]} numberOfLines={1}>
          {fmt(amount, currency)}
        </Text>
      </View>
      {(!!action || !!note) && (
        <View style={[s.text, s.actionRow]} pointerEvents="box-none">
          {action && <Button variant="black" size="small" label={action.label} icon={action.icon} onPress={() => { selectionHaptic(); action.onPress(); }} />}
          {!!note && <Text pointerEvents="none" style={[s.meta, s.note, { color: fg }]} numberOfLines={2}>{note}</Text>}
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  // Cut off at its rounded edges (the group cards' corners), so the rat runs off them.
  card: { justifyContent: 'center', overflow: 'hidden' },
  rat: { position: 'absolute', right: 0 },
  coinRat: { position: 'absolute', right: 0, bottom: 0 },
  // Kept clear of the rat.
  text: { maxWidth: '58%' },
  words: { width: `${WORDS_SHARE * 100}%`, flexShrink: 0 },
  // Home's card styles: the greeting's size for the amount, with a tight line box so it sits close to the lines around
  // it (the compact one is the group cards' amount) …
  amount: { ...Type.display, color: C.text, lineHeight: 42 },
  // The line over Home's amount, and the strip of a card behind another (its words and its amount, on one line).
  lead: { ...Type.labelMedium, color: C.text },
  ratsLine: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, flexShrink: 1 },
  stacked: { borderRadius: Radius.lg },
  behind: {
    height: HEIGHT, borderRadius: Radius.lg, borderWidth: 2, borderColor: 'transparent',
    flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: Spacing.md,
    paddingHorizontal: Spacing.lg, paddingTop: Spacing.lg,
  },
  behindLabel: { ...Type.cardTitle, fontSize: 16, color: C.text, flexShrink: 1 },
  behindAmount: { ...Type.cardTitle, fontSize: 16, color: C.text },
  amountCompact: { ...Type.h3, color: C.text, lineHeight: 24, flexShrink: 1 },
  amountRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  // … and the small print.
  meta: { ...Type.caption },
  // Home's card: its own padding, now that the press is a layer inside it.
  full: { padding: Spacing.lg, borderRadius: Radius.lg },
  // The button with the nudge line beside it.
  actionRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginTop: Spacing.md },
  note: { flexShrink: 1 },
  // Over the card's top right corner, clear of the rat's ear.
});
