import { useEffect, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation, interpolate, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withSpring, withTiming,
} from 'react-native-reanimated';
import { CheeseIcon } from '@/components/FigmaIcons';
import { C } from '@/constants/colors';
import { Radius } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { lightHaptic, mediumHaptic, selectionHaptic, successHaptic } from '@/utils/haptics';
import { Text } from './Text';

const HEIGHT = 64;
const PAD = 8;
const CHEESE = 44;
// The outline as heavy as Home's cheese has it (its 14px of 150), not an icon's hairline.
const CHEESE_LINE = 3.5;
// How far along the track (0–1) a let-go still counts: past it the cheese runs on to the end and it's done.
const DONE_AT = 0.85;
// A haptic tick each time the cheese crosses one of this many steps along the track.
const TICKS = 10;

/**
 * A black pill with the cheese at its left, dragged right to confirm ("Slide to settle"). At rest the cheese edges
 * right now and then, to show it moves; picked up it grows a little, rolls as it goes, and ticks under the finger;
 * let go short of the end and it springs back, reach it and it pops, with a success buzz, and `onConfirm` runs.
 */
export function SlideToConfirm({ label, onConfirm, disabled }: { label: string; onConfirm: () => void; disabled?: boolean }) {
  const [width, setWidth] = useState(0);
  const x = useSharedValue(0);
  const start = useSharedValue(0);
  const hint = useSharedValue(0);
  const lift = useSharedValue(1);
  const tick = useSharedValue(0);
  const max = Math.max(width - CHEESE - PAD * 2, 1);

  // The nudge at rest: a hop to the right every couple of seconds, until it's touched.
  useEffect(() => {
    if (disabled) { hint.set(0); return; }
    hint.set(withRepeat(withSequence(withDelay(1800, withTiming(14, { duration: 260 })), withSpring(0, { damping: 6, stiffness: 180 })), -1));
    return () => cancelAnimation(hint);
  }, [disabled, hint]);

  const done = () => { successHaptic(); onConfirm(); };
  const pan = Gesture.Pan()
    .enabled(!disabled && width > 0)
    .activeOffsetX([-4, 4])
    .failOffsetY([-14, 14])
    .onBegin(() => {
      cancelAnimation(hint);
      hint.set(withTiming(0, { duration: 120 }));
      start.set(x.get());
      tick.set(0);
      lift.set(withSpring(1.18, { damping: 12, stiffness: 260 }));
      runOnJS(mediumHaptic)();
    })
    .onUpdate((e) => {
      const next = Math.min(Math.max(start.get() + e.translationX, 0), max);
      x.set(next);
      const step = Math.floor((next / max) * TICKS);
      if (step !== tick.get()) { tick.set(step); runOnJS(selectionHaptic)(); }
    })
    .onFinalize(() => {
      if (x.get() >= max * DONE_AT) {
        x.set(withTiming(max, { duration: 140 }, (finished) => {
          if (!finished) return;
          // The landing: a pop, then the step moves on.
          lift.set(withSequence(withSpring(1.45, { damping: 8, stiffness: 300 }), withSpring(1, { damping: 10, stiffness: 200 })));
          runOnJS(done)();
          // Back to the start, should the step stay on screen (a sheet that comes back to it).
          x.set(withDelay(500, withTiming(0, { duration: 300 })));
        }));
      } else {
        if (x.get() > 4) runOnJS(lightHaptic)();
        lift.set(withSpring(1));
        x.set(withSpring(0, { damping: 14, stiffness: 200 }));
      }
    });

  // Rolls one turn and a bit across the track, as a wheel of cheese would.
  const cheese = useAnimatedStyle(() => ({
    transform: [
      { translateX: x.get() + hint.get() },
      { rotate: `${(x.get() / max) * 420 + hint.get() * 1.5}deg` },
      { scale: lift.get() },
    ],
  }));
  // The words fade and drift right as the cheese comes over them.
  const words = useAnimatedStyle(() => ({
    opacity: interpolate(x.get(), [0, max * 0.55], [1, 0], 'clamp'),
    transform: [{ translateX: interpolate(x.get(), [0, max], [0, 24], 'clamp') }],
  }));

  return (
    <View style={[s.track, disabled && s.disabled]} onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
      accessible accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }}
      accessibilityActions={[{ name: 'activate' }]} onAccessibilityAction={() => { if (!disabled) done(); }}>
      <Animated.View style={[s.words, words]} pointerEvents="none">
        <Text style={s.label} numberOfLines={1}>{label}</Text>
      </Animated.View>
      <GestureDetector gesture={pan}>
        <Animated.View style={[s.cheese, cheese]} hitSlop={12}>
          <CheeseIcon size={CHEESE} filled fillColor={C.yellow} color={C.text} weight={CHEESE_LINE} />
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const s = StyleSheet.create({
  track: { height: HEIGHT, borderRadius: Radius.pill, backgroundColor: C.text, paddingHorizontal: PAD, justifyContent: 'center' },
  disabled: { opacity: 0.4 },
  // The label centred in the room right of the cheese.
  words: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, justifyContent: 'center', paddingLeft: CHEESE + PAD * 2, paddingRight: PAD * 3 },
  label: { ...Type.button, color: C.bg, textAlign: 'center' },
  cheese: { width: CHEESE, height: CHEESE, alignItems: 'center', justifyContent: 'center' },
});
