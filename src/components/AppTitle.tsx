import { StyleProp, StyleSheet, TextStyle, View, ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { Text } from '@/components/design/Text';

// The cheese from the app icon (172×150), sitting on the baseline at the end of the title. Also on
// the Home tab's header.
export const CHEESE = require('../../assets/images/cheese.png');
const CHEESE_H_EM = 0.6;
export const CHEESE_RATIO = 172 / 150;
// The cheese's outline is 14px of its 150px height; the crumb's matches it.
const CHEESE_STROKE = 14 / 150;
const CRUMB_EM = 0.17;

/**
 * Where the crumb is, at a title font size `fs`: it rests on the floor a little to the right of the
 * cheese (`restLeft`, from the cheese's left edge), and `fromCheese` is the move from there back to
 * its spot on the cheese's face, where it appears on the opening screen before dropping.
 */
export function crumbGeometry(fs: number) {
  const cheeseW = fs * CHEESE_H_EM * CHEESE_RATIO, cheeseH = fs * CHEESE_H_EM, crumb = fs * CRUMB_EM;
  const restLeft = cheeseW + fs * 0.08;
  return { restLeft, fromCheese: { x: cheeseW * 0.68 - crumb / 2 - restLeft, y: -(cheeseH * 0.5 - crumb / 2) } };
}
// Stacked, "RAT" and the cheese are about 2.8 font-sizes wide: a font size of width / 3.7 leaves the
// title about three quarters of the way across. The welcome and sign in/up screens both use it.
export function stackedTitleSize(width: number) {
  return Math.min(110, width / 3.7);
}

/**
 * "TAB RAT" with the cheese after it: the title of the welcome and sign in/up screens. On one line
 * by default (centre it where it's placed), or `stacked` on two, "TAB" over "RAT" + the cheese,
 * left-aligned.
 */
export function AppTitle({ style, size = Type.hero.fontSize, stacked, cheeseStyle, crumbStyle }: {
  style?: StyleProp<ViewStyle>; size?: number; stacked?: boolean;
  /** Extra (animated) style for the cheese — the opening screen drops it in. */
  cheeseStyle?: any;
  /** Given, a crumb rests on the floor just right of the cheese, moved by this (animated) style —
   *  the opening screen drops it from the cheese (see `crumbGeometry`). */
  crumbStyle?: any;
}) {
  const fs = size;
  // Stacked, the two lines sit closer together. The cheese keeps its place against the baseline
  // however tall the line is: the line's bottom is (lh / 2 - 0.35) font-sizes under it, so that is
  // how far up the cheese's bottom edge goes to sit level with the letters' feet.
  const lh = stacked ? 0.9 : 1.05;
  // A line height under the font's own clips the tops of the letters on a phone, so the text gets a
  // roomy one and negative margins pull its box back to `lh` for the layout (and the cheese).
  const TEXT_LH = 1.3;
  const text = { fontSize: fs, lineHeight: fs * TEXT_LH, marginVertical: -fs * (TEXT_LH - lh) / 2 };
  const crumb = fs * CRUMB_EM;
  // The cheese's black outline is inside its picture, so its outer bottom edge, not its inner one, is level with the
  // letters' feet: the cheese is lifted by the outline's own thickness.
  const cheese = (
    <View style={{ marginLeft: fs * 0.04, marginBottom: fs * (lh / 2 - 0.35 + CHEESE_H_EM * CHEESE_STROKE) }}>
      <Animated.Image source={CHEESE} resizeMode="contain"
        style={[{ width: fs * CHEESE_H_EM * CHEESE_RATIO, height: fs * CHEESE_H_EM }, cheeseStyle]} />
      {crumbStyle && (
        <Animated.View style={[s.crumb, {
          width: crumb, height: crumb, borderRadius: crumb / 2,
          borderWidth: fs * CHEESE_H_EM * CHEESE_STROKE, bottom: 0, left: crumbGeometry(fs).restLeft,
        }, crumbStyle]} />
      )}
    </View>
  );
  if (stacked) {
    return (
      <View style={style}>
        <Text style={[s.name, text]} numberOfLines={1}>Tab</Text>
        <View style={s.row}>
          <Text style={[s.name, text]} numberOfLines={1}>Rat</Text>
          {cheese}
        </View>
      </View>
    );
  }
  return (
    <View style={[s.row, style]}>
      <Text style={[s.name, text]} numberOfLines={1}>Tab Rat</Text>
      {cheese}
    </View>
  );
}

/** The slogan under the title, on the welcome and sign in/up screens. */
export function AppSlogan({ style }: { style?: StyleProp<TextStyle> }) {
  return <Text style={[s.slogan, style]}>let the rat keep the tab</Text>;
}

const s = StyleSheet.create({
  slogan: { ...Type.h2, color: '#AEB7DE', lineHeight: 32, marginTop: Spacing.xl },
  row: { flexDirection: 'row', alignItems: 'flex-end' },
  // A circle in the cheese's own yellow and black outline.
  crumb: { position: 'absolute', backgroundColor: C.yellow, borderColor: C.text },
  name: { ...Type.hero, color: C.text, textTransform: 'uppercase' },
});
