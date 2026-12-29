import { useEffect, type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming, ZoomIn } from 'react-native-reanimated';
import { PEEKING_RAT, PeekingRatArt } from '@/components/FigmaIcons';
import { Chevron } from '@/components/design';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Radius, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';

/**
 * The pieces the games behind Home's cheese share, so the games page and every game read as one set: a card with onboarding's peeking rat gripping its top edge, the stat tiles inside it, the confetti
 * behind a win, the clock in the header and the play chevron.
 */

// The peeking rat drawing is 623×467 and its paws start at y=405: above that line it sits over the card, below
// it its paws hang onto the card's face.
const PAWS_AT = 405;
export const peekSize = (width: number) => {
  const height = (width * PEEKING_RAT.h) / PEEKING_RAT.w;
  return { height, above: (width * PAWS_AT) / PEEKING_RAT.w };
};

/** The peeking rat alone, for a card it grips that isn't a `PeekCard` (the games page's first card). */
export function PeekingRat({ width, style }: { width: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View pointerEvents="none" style={[{ zIndex: 2 }, style]}>
      <PeekingRatArt width={width} color={C.text} fillColor={C.bg} filled />
    </View>
  );
}

/** A coloured card with the peeking rat on its top edge, on the right: Rat math's problem and result, a game's start. */
export function PeekCard({ bg, ratWidth = 150, children, style, cardStyle }: {
  bg: string; ratWidth?: number; children: React.ReactNode;
  style?: StyleProp<ViewStyle>; cardStyle?: StyleProp<ViewStyle>;
}) {
  const { above } = peekSize(ratWidth);
  return (
    <View style={[{ paddingTop: above }, style]}>
      <View style={[s.peekCard, { backgroundColor: bg }, cardStyle]}>{children}</View>
      <PeekingRat width={ratWidth} style={s.peekRat} />
    </View>
  );
}

/** A figure in a pale tile, its label under it: "10/10 right", "15s your time". Two or three share a row. */
export function StatTile({ value, label, bg }: { value: string; label: string; bg: string }) {
  return (
    <View style={[s.tile, { backgroundColor: bg }]}>
      <Text style={s.tileValue} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      <Text style={s.tileLabel} numberOfLines={1}>{label}</Text>
    </View>
  );
}

/** A pill at the right of a game's header: the seconds, counting up in Rat math, or a game's score. */
export function HeaderChip({ label, icon }: { label: string; icon?: ReactNode }) {
  return <View style={[s.timer, icon != null && s.timerWithIcon]}>{icon}<Text style={s.timerText}>{label}</Text></View>;
}

/** A game card's play button: the chevron, its black stroke alone — no fill, no circle behind it. */
export function PlayChevron() {
  return <Chevron direction="right" />;
}

// Where the confetti sits, as fractions of the area, with its colour and shape — fixed, so it always looks placed.
const CONFETTI = [
  { x: 0.05, y: 0.06, c: C.tripBg, sq: true }, { x: 0.33, y: 0.02, c: C.successBg, sq: false },
  { x: 0.88, y: 0.1, c: C.tripBg, sq: false }, { x: 0.22, y: 0.22, c: C.yellow, sq: false },
  { x: 0.62, y: 0.16, c: C.purpleBg, sq: true }, { x: 0.76, y: 0.3, c: C.successBg, sq: true },
  { x: 0.08, y: 0.38, c: C.purpleBg, sq: false }, { x: 0.5, y: 0.34, c: C.yellow, sq: true },
  { x: 0.94, y: 0.44, c: C.homeBg, sq: false }, { x: 0.4, y: 0.1, c: C.homeBg, sq: true },
] as const;

/** Bits of colour scattered over a win, popping in one after another. Lay it over the area, behind the card. */
export function Confetti() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {CONFETTI.map((p, i) => (
        <Animated.View key={i} entering={ZoomIn.delay(i * 40).springify()}
          style={[s.bit, p.sq ? s.square : s.round, { left: `${p.x * 100}%`, top: `${p.y * 100}%`, backgroundColor: p.c }]} />
      ))}
    </View>
  );
}

/** A text cursor, blinking, after what's typed in Rat math's answer box. */
export function BlinkingCursor() {
  const on = useSharedValue(1);
  useEffect(() => {
    on.set(withRepeat(withSequence(withTiming(1, { duration: 450 }), withTiming(0, { duration: 450 })), -1));
  }, [on]);
  const style = useAnimatedStyle(() => ({ opacity: on.get() > 0.5 ? 1 : 0 }));
  return <Animated.View style={[s.cursor, style]} />;
}

/**
 * A mousetrap, from plain shapes until there's a drawing of one: a wooden base with its bar, set (bar back) or
 * snapped (bar over). Trap dodge's tiles and its card.
 */
export function MouseTrap({ width, snapped = false }: { width: number; snapped?: boolean }) {
  const h = width * 0.42, bar = Math.max(2, width * 0.07);
  return (
    <View style={[s.trapBase, { width, height: h, borderRadius: width * 0.1 }]}>
      <View style={[s.trapBar, { height: bar, width: width * 0.62, top: snapped ? h * 0.5 - bar / 2 : h * 0.18 }]} />
      {!snapped && <View style={[s.trapBait, { width: width * 0.16, height: width * 0.16, borderRadius: width * 0.04 }]} />}
    </View>
  );
}

/** Fades a game's overlay in. */
export const overlayIn = FadeIn.duration(180);

const s = StyleSheet.create({
  peekCard: { borderRadius: Radius.xl, padding: Spacing.xl },
  peekRat: { position: 'absolute', top: 0, right: Spacing.lg },

  tile: { flex: 1, alignItems: 'center', paddingVertical: Spacing.md, borderRadius: Radius.lg },
  tileValue: { ...Type.h3, color: C.text },
  tileLabel: { ...Type.caption, color: C.textSub },

  timer: { backgroundColor: C.card, borderRadius: Radius.pill, paddingHorizontal: Spacing.md, height: 32, justifyContent: 'center' },
  timerWithIcon: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  timerText: { ...Type.pillLabel, color: C.text },


  bit: { position: 'absolute' },
  square: { width: 11, height: 11, borderRadius: 3, transform: [{ rotate: '18deg' }] },
  round: { width: 9, height: 9, borderRadius: 5 },

  trapBase: { backgroundColor: C.yellowPressed, borderWidth: 2, borderColor: C.text, justifyContent: 'center', alignItems: 'flex-end', paddingRight: '12%' },
  trapBar: { position: 'absolute', left: '10%', backgroundColor: C.text, borderRadius: 2 },
  trapBait: { backgroundColor: C.yellow, borderWidth: 1.5, borderColor: C.text },

  cursor: { width: 2.5, height: 30, borderRadius: 1, backgroundColor: C.text, marginLeft: 2 },
});
