import { Animated, StyleSheet } from 'react-native';
import { C } from '@/constants/colors';

/**
 * The dark layer laid over the page behind every pop-up, sheet, fan menu and receipt peek: the one
 * place its colour lives, so making the dim darker or lighter is a change here alone. It fills its
 * parent and lets taps through to whatever it sits in (a `ModalBackdrop`, `FanDim`'s Pressable).
 * Pass `opacity` (an Animated value, 0–1) to fade it with a sheet's rise; leave it out for a dim that
 * comes and goes with its Modal. Inside a `ModalBackdrop`, use its `dim` prop instead of placing this.
 */
export function Dim({ opacity }: { opacity?: Animated.Value | Animated.AnimatedInterpolation<number> }) {
  return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, s.dim, opacity != null && { opacity }]} />;
}

const s = StyleSheet.create({
  dim: { backgroundColor: C.scrim },
});
