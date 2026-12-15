import { useEffect, useRef } from 'react';
import * as SplashScreen from 'expo-splash-screen';
import { Image, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';
import { CHEESE, CHEESE_RATIO, crumbGeometry } from '@/components/AppTitle';
import { C } from '@/constants/colors';

// The native splash screen: this image, `imageWidth` (app.json) wide, centred. The opening screen
// starts as exactly that picture, so the hand-over from one to the other can't show — nothing in the
// title changes size or moves — and then a crumb drops off the cheese.
const SPLASH = require('../../assets/images/splash-icon.png');
const BOX = 260;
const SPLASH_PX = 456;
const K = BOX / SPLASH_PX;
// The cheese in the splash image (in its pixels): its left edge, top edge and width.
const CHEESE_AT = { x: 315, y: 273, w: 75 };
const cheeseW = CHEESE_AT.w * K;
const cheeseH = cheeseW / CHEESE_RATIO;
const cheeseLeft = CHEESE_AT.x * K;
const cheeseTop = CHEESE_AT.y * K;
// The title's font size that makes the cheese this big (see AppTitle), which sizes the crumb.
const FONT = cheeseH / 0.6;

// Still for a moment, as the splash was, then a crumb appears on the cheese, pops up a little, and
// drops off its right side to the floor, bouncing to rest.
const START_MS = 0;
// The cheese falls from the very top of the screen and bounces to rest in its place; the crumb comes
// off it once it has landed.
const FALL_MS = 600;
const CRUMB_AT_MS = START_MS + FALL_MS;
const CRUMB_POP_MS = 160;
const CRUMB_MS = 600;
// Long enough for the crumb to land and rest a moment before the fade.
const HOLD_MS = 500;
const FADE_MS = 250;

// Whether this JS session has already played the drop: a remount of the screen must not play it again.
let introPlayed = false;

// Shown every time the app opens, before anything else: the splash picture, "TAB RAT" and its
// cheese, a crumb dropping off it, then a fade out to the app.
export function IntroScreen({ onDone }: { onDone: () => void }) {
  const { fromCheese } = crumbGeometry(FONT);
  const { height } = useWindowDimensions();
  // How far above its place the screen's top edge is (the box is centred), plus the cheese's own height
  // so it starts fully off the screen.
  const FALL_FROM = -((height - BOX) / 2 + cheeseTop + cheeseH);
  const fade = useSharedValue(1);
  // The crumb: whether it's showing yet, its sideways progress (0 on the cheese, 1 at rest), and its
  // height above rest.
  const cheeseY = useSharedValue(FALL_FROM);
  const cheeseShown = useSharedValue(0);
  const crumbShown = useSharedValue(0);
  const crumbX = useSharedValue(0);
  const crumbY = useSharedValue(fromCheese.y);

  // The native splash stays up until this screen's copy of its picture is on screen right over it
  // (or, if that's slow, a moment), so the hand-over is the same picture in the same place. The
  // animation starts then, never earlier (it would play unseen under the splash) and never twice
  // (the picture's load and the fallback timer both land here; so can a remount of this screen).
  const started = useRef(false);
  const doneTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const start = () => {
    if (started.current) return;
    started.current = true;
    if (introPlayed) { onDone(); return; }
    introPlayed = true;
    requestAnimationFrame(() => SplashScreen.hideAsync().catch(() => {}));
    cheeseShown.value = 1;
    cheeseY.value = withTiming(0, { duration: FALL_MS, easing: Easing.bounce });
    crumbShown.value = withDelay(CRUMB_AT_MS, withTiming(1, { duration: 0 }));
    crumbX.value = withDelay(CRUMB_AT_MS, withTiming(1, { duration: CRUMB_MS, easing: Easing.out(Easing.quad) }));
    crumbY.value = withDelay(CRUMB_AT_MS, withSequence(
      withTiming(fromCheese.y - FONT * 0.12, { duration: CRUMB_POP_MS, easing: Easing.out(Easing.quad) }),
      withTiming(0, { duration: CRUMB_MS - CRUMB_POP_MS, easing: Easing.bounce }),
    ));
    const end = CRUMB_AT_MS + HOLD_MS;
    fade.value = withDelay(end, withTiming(0, { duration: FADE_MS }));
    doneTimer.current = setTimeout(onDone, end + FADE_MS);
  };
  useEffect(() => {
    const t = setTimeout(start, 1200);
    return () => { clearTimeout(t); clearTimeout(doneTimer.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cheeseStyle = useAnimatedStyle(() => ({ opacity: cheeseShown.value, transform: [{ translateY: cheeseY.value }] }));
  const wrap = useAnimatedStyle(() => ({ opacity: fade.value }));
  const crumbStyle = useAnimatedStyle(() => ({
    opacity: crumbShown.value,
    transform: [
      { translateX: fromCheese.x * (1 - crumbX.value) },
      { translateY: crumbY.value },
      { rotate: `${crumbX.value * 240}deg` },
    ],
  }));

  const crumb = FONT * 0.17;
  return (
    <Animated.View style={[s.screen, wrap]}>
      <View style={s.box}>
        <Image source={SPLASH} style={s.image} resizeMode="contain" fadeDuration={0} onLoad={start} />
        <Animated.Image source={CHEESE} resizeMode="contain"
          style={[{ position: 'absolute', left: cheeseLeft, top: cheeseTop, width: cheeseW, height: cheeseH }, cheeseStyle]} />
        <Animated.View style={[s.crumb, {
          width: crumb, height: crumb, borderRadius: crumb / 2, borderWidth: cheeseH * (14 / 150),
          left: cheeseLeft + crumbGeometry(FONT).restLeft, top: cheeseTop + cheeseH - crumb,
        }, crumbStyle]} />
      </View>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg },
  box: { width: BOX, height: BOX },
  image: { width: BOX, height: BOX },
  crumb: { position: 'absolute', backgroundColor: C.yellow, borderColor: C.text },
});
