import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Modal, StyleSheet, View, useWindowDimensions, type View as RNView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PlusIcon } from '@/components/FigmaIcons';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { MENU_PILL_ICON, MenuPill } from './MenuPill';
import { FanDim, FanRise, fanHideMs, useFanMotion } from './fanMotion';
import { ModalBackdrop } from './ModalBackdrop';

/** Where the button that opens the menu sits on screen. */
export type FanAnchor = { x: number; y: number; width: number; height: number };

export type FanItem = {
  key: string;
  label: string;
  Icon: React.ComponentType<{ color?: string; size?: number }>;
  pressBorderColor: string;
  /** The label's and icon's colour — C.error for a destructive one (Remove), with C.errorSoft as its press stroke. */
  color?: string;
  onPress: () => void;
};

/**
 * The rule for every fan menu: the pills come out on the side of the screen the button that opened it is on,
 * lined up with that side's page margin — a button on the left fans out along the left edge, one on the right
 * (or dead centre) along the right. The tab bar's + is the one exception: its pills are centred over it (PlusMenu). Spread into the pills' container's style.
 */
export function fanSide(anchor: FanAnchor, screenWidth: number) {
  const side: 'left' | 'right' = anchor.x + anchor.width / 2 < screenWidth / 2 ? 'left' : 'right';
  return {
    side,
    style: side === 'left'
      ? { left: Spacing.screen, alignItems: 'flex-start' as const }
      : { right: Spacing.screen, alignItems: 'flex-end' as const },
  };
}

/** Measures the tapped button, for `anchor`. */
export function measureFanAnchor(ref: React.RefObject<RNView | null>, then: (anchor: FanAnchor) => void) {
  ref.current?.measureInWindow((x, y, width, height) => then({ x, y, width, height }));
}

// How far the pills sit from the button.
const PILL_GAP = Spacing.md;

/**
 * A + that turns a quarter turn into an X as `turn` goes 0 → 1. Takes `color` and `size` from the Button it sits in,
 * like any other button icon.
 */
export function TurningPlus({ turn, color, size }: { turn?: Animated.Value; color?: string; size?: number }) {
  const rotate = turn ? turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '45deg'] }) : '0deg';
  return (
    <Animated.View style={{ transform: [{ rotate }] }}>
      <PlusIcon color={color} size={size} />
    </Animated.View>
  );
}

/**
 * The + button's menu, for any button: the page dims and the pills spring out of the button one after another,
 * nearest the button first, on the button's side of the screen (`fanSide`) — above it, or under it when the button
 * is in the top half of the screen (like a profile photo near the top), as the photo menu does. The button is drawn again in its place
 * over the dim (`button`), its + turned into the X that closes the menu. A pill closes the menu, then does its thing.
 */
export function FanMenu({ anchor, items, button: ButtonCopy, onClose }: {
  anchor: FanAnchor;
  /** Top to bottom, as they're shown. */
  items: FanItem[];
  /** The button that opened it, drawn over the dim in its own place: given the + → X turn (a button with no + ignores
   * it), and its press closes the menu. */
  button: React.ComponentType<{ turn: Animated.Value; onPress: () => void }>;
  onClose: () => void;
}) {
  const win = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [turn] = useState(() => new Animated.Value(0));
  // Under the button when it's in the top half of the screen, over it otherwise.
  const below = anchor.y + anchor.height / 2 < win.height * 0.55;
  const count = items.length;
  // The shared fan motion (fanMotion.tsx); its pills count from the one nearest the button: the top one under it,
  // the bottom one over it.
  const { fade, pop, show, hide } = useFanMotion(count);
  const near = (i: number) => pop[below ? i : count - 1 - i];
  // A tall menu is kept on screen: moved up, or down, over the button if it has to be.
  const [height, setHeight] = useState(0);
  const edge = Spacing.md;
  const place = below
    ? { top: Math.min(anchor.y + anchor.height + PILL_GAP, win.height - insets.bottom - edge - height) }
    : { bottom: Math.min(win.height - anchor.y + PILL_GAP, win.height - insets.top - edge - height) };
  const closing = useRef(false);

  const turnTo = (toValue: number, duration: number) =>
    Animated.timing(turn, { toValue, duration, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  useEffect(() => {
    turnTo(1, 260);
    return show();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const close = (then?: () => void) => {
    if (closing.current) return;
    closing.current = true;
    turnTo(0, fanHideMs(count));
    hide(count, () => { onClose(); then?.(); });
  };

  return (
    <Modal visible transparent animationType="none" onRequestClose={() => close()}>
      <ModalBackdrop style={s.fill} onPress={() => {}} lift={false}>
        {/* Closing is the dim layer's job, a sibling behind the pills, so a tap on them doesn't close it. */}
        <FanDim fade={fade} onPress={() => close()} />
        <View style={[s.button, { left: anchor.x, top: anchor.y, width: anchor.width, height: anchor.height }]}>
          <ButtonCopy turn={turn} onPress={() => close()} />
        </View>
        {/* After the button, so a menu moved over it to stay on screen is drawn on top. */}
        <View pointerEvents="box-none" onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
          style={[s.pills, fanSide(anchor, win.width).style, place]}>
          {items.map((it, i) => (
            <FanRise key={it.key} v={near(i)} from={below ? 'above' : 'below'}>
              <MenuPill label={it.label} pressBorderColor={it.pressBorderColor} onPress={() => close(it.onPress)} color={it.color}
                icon={<it.Icon color={it.color ?? C.text} size={MENU_PILL_ICON} />} />
            </FanRise>
          ))}
        </View>
      </ModalBackdrop>
    </Modal>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  pills: { position: 'absolute', gap: Spacing.sm },
  button: { position: 'absolute', justifyContent: 'center' },
});
