import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';

import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { Card } from './Card';
import { CircleIconButton } from './CircleIconButton';
import { Text } from './Text';

/**
 * Something the restaurant decided that changes what a bill comes to — a service charge already
 * in the total, a surcharge for paying by card — said over the line items it changes.
 *
 * The shared `Card` at the same corner as every other card on the page, filled pale over a stroke
 * of the same hue: the same soft-fill treatment as the owes / is owed chips, so it reads as the
 * app telling you something rather than another row of the bill to work through. One component
 * for all of them, because a bill carrying two notices has to read as a pair, and two copies of
 * the same box in two files is exactly how that stops being true — `tone` is all that separates
 * them, so they're one shape in two colours rather than two shapes.
 *
 * `below` is for a notice that also holds the choice it's about; `onDismiss` for one that's only
 * news. A notice is one or the other — there's nothing to dismiss when it carries a control.
 */
export function NoticeCard({ icon, text, tone = 'yellow', below, onDismiss, style }: {
  icon: React.ReactNode;
  text: string;
  /** Which of the two fills: one bill can carry a notice of each, and they shouldn't merge. */
  tone?: 'yellow' | 'blue';
  /** A control under the sentence, inset to the card's own edges (e.g. a row of chips). */
  below?: React.ReactNode;
  onDismiss?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Card row={false} style={[s.card, TONES[tone], style]}>
      <View style={s.top}>
        {/* A fixed slot, because `sizeFor` scales an icon on its longest edge: two icons passed
            the same `size` come out different widths whenever their artboards differ, which slid
            the sentence left and right between one notice and the next. Each call site picks the
            `size` that makes its icon the same HEIGHT as the others; the slot does the rest. */}
        <View style={s.iconSlot}>{icon}</View>
        <Text style={s.text} numberOfLines={2}>{text}</Text>
        {!!onDismiss && <CircleIconButton variant="close" size={18} onPress={onDismiss} />}
      </View>
      {below}
    </Card>
  );
}

// Only the fill and stroke differ between tones — one box, two colourways.
const TONES = StyleSheet.create({
  yellow: { backgroundColor: C.yellowSoft, borderColor: C.yellow },
  blue: { backgroundColor: C.blueSoft, borderColor: C.homeBg },
});

const s = StyleSheet.create({
  card: {
    borderWidth: 1.5,
    paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, gap: Spacing.sm,
  },
  top: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  iconSlot: { width: 24, alignItems: 'center' },
  // A sentence, not a heading — the body weight, in the page's own text colour.
  text: { ...Type.cardDesc, color: C.text, flex: 1 },
});
