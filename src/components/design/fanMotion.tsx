import { useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { Dim } from './Dim';

// The one show/hide animation every fan menu uses (FanMenu, the photo menu, the tab bar's +): no menu animates
// its pills or its dim any other way.
const STAGGER = 60;
const FADE_IN_MS = 200;
// How far a pill travels in from the button's side.
const TRAVEL = 90;
// One pill's way out: pulled a touch further (where the spring overshot), then dropping away.
const BUMP_MS = 90;
const AWAY_MS = 200;

/** How long hiding `count` pills takes: the last one's start and its own bump and drop. */
export const fanHideMs = (count: number) => STAGGER * Math.max(count - 1, 0) + BUMP_MS + AWAY_MS;

/**
 * The fan menu's motion. `pop[i]` drives pill `i`, counted from the one nearest the button (0). `show(n)` dims the page
 * and springs the first `n` pills in one after another, nearest first; `hide(n, then)` sends them back the way they
 * came, farthest first, as the dim fades, then calls `then`. `rise`/`drop` move the pills alone, the dim staying put
 * (the + menu swapping to its scanner and back).
 */
export function useFanMotion(max: number) {
  const [fade] = useState(() => new Animated.Value(0));
  const [pop] = useState(() => Array.from({ length: max }, () => new Animated.Value(0)));
  const fadeTo = (toValue: number, duration: number) =>
    Animated.timing(fade, { toValue, duration, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  const rise = (n = max) => {
    pop.forEach((v) => v.setValue(0));
    const a = Animated.stagger(STAGGER, pop.slice(0, n).map((v) =>
      Animated.spring(v, { toValue: 1, speed: 14, bounciness: 14, useNativeDriver: true })));
    a.start();
    return () => a.stop();
  };
  const drop = (n: number, then?: () => void) =>
    Animated.stagger(STAGGER, pop.slice(0, n).reverse().map((v) => Animated.sequence([
      Animated.timing(v, { toValue: 1.1, duration: BUMP_MS, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.timing(v, { toValue: 0, duration: AWAY_MS, easing: Easing.in(Easing.cubic), useNativeDriver: true }),
    ]))).start(() => then?.());
  const show = (n = max) => { fade.setValue(0); fadeTo(1, FADE_IN_MS); return rise(n); };
  const hide = (n: number, then?: () => void) => { fadeTo(0, fanHideMs(n)); drop(n, then); };
  return { fade, pop, show, hide, rise, drop };
}

/**
 * One pill coming in as `v` goes 0 → 1, from the button's side: `from="below"` when the pills sit above their button
 * (they rise up out of it), `"above"` when they hang under it. A spring's overshoot past 1 is the bounce.
 */
export function FanRise({ v, from, style, children }: {
  v: Animated.Value; from: 'below' | 'above'; style?: StyleProp<ViewStyle>; children: React.ReactNode;
}) {
  return (
    <Animated.View style={[style, {
      opacity: v.interpolate({ inputRange: [0, 0.5], outputRange: [0, 1], extrapolate: 'clamp' }),
      transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [from === 'below' ? TRAVEL : -TRAVEL, 0] }) }],
    }]}>
      {children}
    </Animated.View>
  );
}

/** The dimmed page behind a fan menu, fading with `fade`; tapping it closes the menu. Put it behind the pills. */
export function FanDim({ fade, onPress }: { fade: Animated.Value; onPress: () => void }) {
  return (
    <Pressable style={StyleSheet.absoluteFill} onPress={onPress} accessibilityLabel="Close menu">
      <Dim opacity={fade} />
    </Pressable>
  );
}
