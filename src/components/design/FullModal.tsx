import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CircleIconButton } from './CircleIconButton';
import { ModalBackdrop } from './ModalBackdrop';
import { Text } from './Text';
import { C } from '@/constants/colors';
import { Radius, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { useKeyboardOverlap } from '@/utils/keyboard';

// A whole page drawn as a sheet: the Add expense sheet (AddExpenseMenu) grown to full size — full
// width, rising from the bottom to just under the status bar. For a route presented as a
// transparentModal (editing an expense), so the group's page shows dimmed behind it.

/** A pop-up card's title row: the title, anything beside it, and the close button — as CenteredModal draws it. */
export function ModalHeaderRow({ title, right, onClose }: { title: React.ReactNode; right?: React.ReactNode; onClose: () => void }) {
  return (
    <View style={s.headerRow}>
      <View style={{ flex: 1 }}>{title}</View>
      {right}
      <CircleIconButton variant="close" size={22} color={C.text} onPress={onClose} />
    </View>
  );
}

/** The title as CenteredModal's pop-ups have it, its line tightened to sit level with the close button. */
export const modalTitleStyle = { ...Type.h3, color: C.text, lineHeight: Math.round(Type.h3.fontSize * 1.2) };

/** The sheet's card: CenteredModal's (its padding, gap and radius), full width, its bottom corners square against the screen's edge. */
export const sheetCardStyle = {
  backgroundColor: C.bg, width: '100%', borderTopLeftRadius: Radius.xl, borderTopRightRadius: Radius.xl,
  padding: Spacing.xl, gap: 12, overflow: 'hidden',
} as const;

/**
 * A sheet's bottom padding: the home indicator's room, or — with the keyboard up — the keyboard's own
 * height, so the sheet stays as tall as it was and reaches down behind the keyboard in its own colour,
 * with its contents kept above it.
 */
export const sheetBottomPad = (keyboardOverlap: number, bottomInset: number) =>
  // Under 100 points isn't a keyboard (a hardware keyboard's shortcut bar reports one): it would
  // leave a strip of empty sheet under the buttons.
  (keyboardOverlap > 100 ? keyboardOverlap : bottomInset) + Spacing.xl;

const RISE_MS = 280;
const DROP_MS = 220;

/**
 * 0 → 1 as a sheet opens (the page dims, the sheet rises), back to 0 by `close`, which then calls
 * `then`. Given `active`, it rises only once that's true.
 */
export function useSheetRise(active = true) {
  const [enter] = useState(() => new Animated.Value(0));
  useEffect(() => { if (active) riseSheet(enter); }, [active, enter]);
  return { enter, close: (then: () => void) => dropSheet(enter, then) };
}

/** A sheet's `enter` value from 0 to 1: rising in, the page behind dimming. For sheets that outlive one component (a bill's). */
export function riseSheet(enter: Animated.Value) {
  Animated.timing(enter, { toValue: 1, duration: RISE_MS, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
}

/** Back to 0, the sheet dropping out, then `then`. */
export function dropSheet(enter: Animated.Value, then: () => void) {
  Animated.timing(enter, { toValue: 0, duration: DROP_MS, easing: Easing.in(Easing.cubic), useNativeDriver: true })
    .start(() => then());
}

export function FullModal({ title, enter, onClose, right, children }: {
  title: string;
  /** From useSheetRise: the close button and whatever else leaves should go through its `close`. */
  enter: Animated.Value;
  onClose: () => void;
  /** Beside the close button. */
  right?: React.ReactNode;
  children: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const overlap = useKeyboardOverlap();
  const win = useWindowDimensions();
  const rise = enter.interpolate({ inputRange: [0, 1], outputRange: [win.height, 0] });
  return (
    // Not dismissed by a tap outside: there's a whole form in it to lose.
    <ModalBackdrop style={[s.backdrop, { paddingTop: insets.top + Spacing.md }]} onPress={() => {}} lift={false}>
      <Animated.View style={[StyleSheet.absoluteFill, s.dim, { opacity: enter }]} />
      <Animated.View style={[sheetCardStyle, s.card, { paddingBottom: sheetBottomPad(overlap, insets.bottom), transform: [{ translateY: rise }] }]}>
        <ModalHeaderRow title={<Text style={modalTitleStyle} numberOfLines={1}>{title}</Text>} right={right} onClose={onClose} />
        {children}
      </Animated.View>
    </ModalBackdrop>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  dim: { backgroundColor: 'rgba(0,0,0,0.45)' },
  card: { flex: 1 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
