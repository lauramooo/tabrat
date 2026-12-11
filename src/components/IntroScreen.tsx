import { useEffect } from 'react';
import { StyleSheet, useWindowDimensions } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';
import { AppTitle, crumbGeometry, stackedTitleSize } from '@/components/AppTitle';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';

const FALL_MS = 1000;
// When the cheese lands from its big bounce (Easing.bounce comes down for the second time at 2/2.75
// of the way through; what's left is two small hops), a crumb appears on it, pops up a little, then
// drops off its right side to the floor, bouncing to rest.
const CRUMB_AT_MS = FALL_MS * 2 / 2.75;
const CRUMB_POP_MS = 160;
const CRUMB_MS = 600;
// Long enough for the crumb to land and rest a moment before the fade.
const HOLD_MS = 650;
const FADE_MS = 250;

// Shown every time the app opens, before anything else: "TAB RAT" as on the app icon, with the
// cheese dropping in from the top of the screen and bouncing to rest, a crumb dropping off it, then
// a fade out to the app.
export function IntroScreen({ onDone }: { onDone: () => void }) {
  const { width, height } = useWindowDimensions();
  const size = stackedTitleSize(width - Spacing.screen * 2);
  const { fromCheese } = crumbGeometry(size);
  const fall = useSharedValue(-height);
  const fade = useSharedValue(1);
  // The crumb: whether it's showing yet, its sideways progress (0 on the cheese, 1 at rest), and its
  // height above rest.
  const crumbShown = useSharedValue(0);
  const crumbX = useSharedValue(0);
  const crumbY = useSharedValue(fromCheese.y);

  useEffect(() => {
    fall.value = withTiming(0, { duration: FALL_MS, easing: Easing.bounce });
    crumbShown.value = withDelay(CRUMB_AT_MS, withTiming(1, { duration: 0 }));
    crumbX.value = withDelay(CRUMB_AT_MS, withTiming(1, { duration: CRUMB_MS, easing: Easing.out(Easing.quad) }));
    crumbY.value = withDelay(CRUMB_AT_MS, withSequence(
      withTiming(fromCheese.y - size * 0.12, { duration: CRUMB_POP_MS, easing: Easing.out(Easing.quad) }),
      withTiming(0, { duration: CRUMB_MS - CRUMB_POP_MS, easing: Easing.bounce }),
    ));
    fade.value = withDelay(FALL_MS + HOLD_MS, withTiming(0, { duration: FADE_MS }));
    const timer = setTimeout(onDone, FALL_MS + HOLD_MS + FADE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const wrap = useAnimatedStyle(() => ({ opacity: fade.value }));
  const cheese = useAnimatedStyle(() => ({ transform: [{ translateY: fall.value }] }));
  const crumbStyle = useAnimatedStyle(() => ({
    opacity: crumbShown.value,
    transform: [
      { translateX: fromCheese.x * (1 - crumbX.value) },
      // It rides the cheese's last small hops.
      { translateY: crumbY.value + fall.value },
      { rotate: `${crumbX.value * 240}deg` },
    ],
  }));

  return (
    <Animated.View style={[s.screen, wrap]}>
      <AppTitle stacked size={size} cheeseStyle={cheese} crumbStyle={crumbStyle} />
    </Animated.View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg },
});
