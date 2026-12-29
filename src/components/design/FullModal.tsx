import { useEffect, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ModalGrabber, SwipeToClose } from './ModalGrabber';
import { ModalBackdrop } from './ModalBackdrop';
import { Text } from './Text';
import { C } from '@/constants/colors';
import { Footer, footerEdgeGap, Radius, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { useKeyboardOverlap } from '@/utils/keyboard';
import { Dim } from './Dim';

// A whole page drawn as a sheet: the Add expense sheet (AddExpenseMenu) grown to full size — full
// width, rising from the bottom to just under the status bar. For a route presented as a
// transparentModal (editing an expense), so the group's page shows dimmed behind it.

/**
 * A pop-up card's top: the bar it's swiped down by (`ModalGrabber`), then the title and anything beside it —
 * as CenteredModal draws it. Swiping down calls `onClose`; put the card in a `SwipeToClose` so it follows the finger.
 */
export function ModalHeaderRow({ title, right, onClose }: { title?: React.ReactNode; right?: React.ReactNode; onClose: () => void }) {
  return (
    <ModalGrabber onDismiss={onClose}>
      {(title != null || right != null) && (
        <View style={s.headerRow}>
          <View style={{ flex: 1 }}>{title}</View>
          {right}
        </View>
      )}
    </ModalGrabber>
  );
}

/** The title as CenteredModal's pop-ups have it, its line tightened to sit level with the close button. */
export const modalTitleStyle = { ...Type.h3, color: C.text, lineHeight: Math.round(Type.h3.fontSize * 1.2) };

/**
 * The sheet's card: CenteredModal's gap and radius, full width, its bottom corners square against the screen's edge.
 * Its sides are the page margin (`Spacing.screen`), so what's in it lines up as it does on a page.
 */
export const sheetCardStyle = {
  backgroundColor: C.bg, width: '100%', borderTopLeftRadius: Radius.xl, borderTopRightRadius: Radius.xl,
  paddingHorizontal: Spacing.screen, paddingVertical: Spacing.xl, gap: 12, overflow: 'hidden',
} as const;

/**
 * A sheet's bottom padding: the home indicator's room, or — with the keyboard up — the keyboard's own
 * height, so the sheet stays as tall as it was and reaches down behind the keyboard in its own colour,
 * with its contents kept above it by the same gap a footer keeps above the keyboard (`footerEdgeGap`), so a
 * sheet's buttons sit as far off the keyboard whether they're a footer or the pop-up's own small ones.
 */
export const sheetBottomPad = (keyboardOverlap: number, bottomInset: number) =>
  // Under 100 points isn't a keyboard (a hardware keyboard's shortcut bar reports one): it would
  // leave a strip of empty sheet under the buttons.
  (keyboardOverlap > 100 ? keyboardOverlap + footerEdgeGap(bottomInset) : bottomInset) + Footer.paddingBottom;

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

export function FullModal({ title, header, enter, onClose, right, fit, children }: {
  /** The title, under the bar it's swiped down by. */
  title?: string;
  /** With no `title`: under the bar, dragging with it (Profile's My code | Scan toggle). */
  header?: React.ReactNode;
  /** From useSheetRise: the swipe down and whatever else leaves should go through its `close`. */
  enter: Animated.Value;
  onClose: () => void;
  /** Beside the title. */
  right?: React.ReactNode;
  /** As tall as what's in it (up to the full height), rather than always the full height. */
  fit?: boolean;
  children: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const overlap = useKeyboardOverlap();
  const win = useWindowDimensions();
  const rise = enter.interpolate({ inputRange: [0, 1], outputRange: [win.height, 0] });
  return (
    // A tap outside the card closes it, as on every pop-up. Closing is the dim layer's job, a sibling behind
    // the card, so a tap inside it doesn't bubble up and close it.
    <ModalBackdrop style={[s.backdrop, { paddingTop: insets.top + Spacing.md }]} onPress={() => {}} lift={false}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose}>
        <Dim opacity={enter} />
      </Pressable>
      <SwipeToClose style={fit ? s.fitCard : s.card}>
        <Animated.View style={[sheetCardStyle, fit ? s.fitCard : s.card, { paddingBottom: sheetBottomPad(overlap, insets.bottom), transform: [{ translateY: rise }] }]}>
          {title != null
            ? <ModalHeaderRow title={<Text style={modalTitleStyle} numberOfLines={1}>{title}</Text>} right={right} onClose={onClose} />
            : <ModalHeaderRow title={header} onClose={onClose} />}
          {children}
        </Animated.View>
      </SwipeToClose>
    </ModalBackdrop>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  card: { flex: 1 },
  fitCard: { flexShrink: 1 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
