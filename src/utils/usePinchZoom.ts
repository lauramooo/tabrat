import { Gesture } from 'react-native-gesture-handler';
import { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

/**
 * Pinch to zoom, drag to move about while zoomed, double-tap to jump in and out: the way a photo behaves on an
 * iPhone. The frame (the photo's shape, `width` × `height`) never moves or resizes; only the picture inside it
 * does, zooming about the fingers and never panned past its own edges, so the frame is always full and nothing
 * slides out of it. Put `gesture` on a GestureDetector round the frame (overflow hidden) and `style` on an
 * Animated.View filling it; call `reset` each time the viewer opens. The receipt viewer and the photo viewer share it.
 */
export function usePinchZoom(width: number, height: number) {
  const scale = useSharedValue(1), baseScale = useSharedValue(1);
  const tx = useSharedValue(0), ty = useSharedValue(0), baseX = useSharedValue(0), baseY = useSharedValue(0);
  const pinchX = useSharedValue(0), pinchY = useSharedValue(0);
  const frameW = useSharedValue(1), frameH = useSharedValue(1);
  frameW.value = width; frameH.value = height;
  const reset = () => { scale.value = 1; baseScale.value = 1; tx.value = 0; ty.value = 0; baseX.value = 0; baseY.value = 0; };
  const gesture = Gesture.Simultaneous(
    Gesture.Pinch()
      .onStart((e) => { pinchX.value = e.focalX; pinchY.value = e.focalY; baseX.value = tx.value; baseY.value = ty.value; })
      .onUpdate((e) => {
        'worklet';
        const next = Math.min(5, Math.max(1, baseScale.value * e.scale));
        const k = next / baseScale.value;
        const cx = frameW.value / 2, cy = frameH.value / 2;
        // The point under the fingers when they landed stays under them, wherever they've moved to.
        const x = (e.focalX - cx) - k * (pinchX.value - cx - baseX.value);
        const y = (e.focalY - cy) - k * (pinchY.value - cy - baseY.value);
        const mx = ((next - 1) * frameW.value) / 2, my = ((next - 1) * frameH.value) / 2;
        scale.value = next;
        tx.value = Math.min(mx, Math.max(-mx, x));
        ty.value = Math.min(my, Math.max(-my, y));
      })
      .onEnd(() => {
        baseScale.value = scale.value; baseX.value = tx.value; baseY.value = ty.value;
        if (scale.value <= 1.01) { scale.value = withTiming(1); tx.value = withTiming(0); ty.value = withTiming(0); baseScale.value = 1; baseX.value = 0; baseY.value = 0; }
      }),
    Gesture.Pan()
      .minPointers(1).maxPointers(1)
      .onUpdate((e) => {
        'worklet';
        if (baseScale.value <= 1) return;
        const mx = ((scale.value - 1) * frameW.value) / 2, my = ((scale.value - 1) * frameH.value) / 2;
        tx.value = Math.min(mx, Math.max(-mx, baseX.value + e.translationX));
        ty.value = Math.min(my, Math.max(-my, baseY.value + e.translationY));
      })
      .onEnd(() => { baseX.value = tx.value; baseY.value = ty.value; }),
    Gesture.Tap().numberOfTaps(2).onEnd((e) => {
      'worklet';
      const next = scale.value > 1 ? 1 : 2.5;
      if (next === 1) { tx.value = withTiming(0); ty.value = withTiming(0); baseX.value = 0; baseY.value = 0; }
      else {
        const cx = frameW.value / 2, cy = frameH.value / 2;
        const mx = ((next - 1) * frameW.value) / 2, my = ((next - 1) * frameH.value) / 2;
        const x = Math.min(mx, Math.max(-mx, (cx - e.x) * (next - 1))), y = Math.min(my, Math.max(-my, (cy - e.y) * (next - 1)));
        tx.value = withTiming(x); ty.value = withTiming(y); baseX.value = x; baseY.value = y;
      }
      scale.value = withTiming(next); baseScale.value = next;
    }),
  );
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: scale.value }],
  }));
  return { gesture, style, reset };
}
