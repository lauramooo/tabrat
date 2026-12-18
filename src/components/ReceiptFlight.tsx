import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Image, StyleSheet, View } from 'react-native';
import { C } from '@/constants/colors';
import { measureReceiptIcon, type Rect } from '@/utils/receiptFlight';

const FLY_MS = 720;
const FLASH_MS = 700;
const FLASH_SIZE = 64;

/**
 * A scanned receipt, as it was on screen, shrinking and flying to the receipt button beside the bill's
 * name, where it flashes and settles into its square thumbnail — so anyone can see it's now kept up there,
 * a tap away from every step. Covers the whole sheet without taking touches; `onDone` is called as it
 * lands, when the real button takes over from the thumbnail drawn here.
 */
export function ReceiptFlight({ from, uri, onDone }: { from: Rect; uri: string; onDone: () => void }) {
  const root = useRef<View>(null);
  const [geo, setGeo] = useState<{ origin: { x: number; y: number }; to: Rect } | null>(null);
  const fly = useRef(new Animated.Value(0)).current;
  const flash = useRef(new Animated.Value(0)).current;
  const done = useRef(onDone);
  done.current = onDone;

  // Where this overlay sits in the window, and where the button is: both measured once it's up.
  // The button may not be on screen yet in the first frame after the scan lands, so it's looked for
  // for a few frames before giving up (and handing straight over to the real button).
  useEffect(() => {
    let live = true;
    let raf = 0;
    let tries = 0;
    const look = async () => {
      const to = await measureReceiptIcon();
      if (!live) return;
      if (to && root.current) {
        root.current.measureInWindow((x, y) => { if (live) setGeo({ origin: { x, y }, to }); });
        return;
      }
      if (++tries > 20) { console.warn('[ReceiptFlight] the receipt button was never found'); done.current(); return; }
      raf = requestAnimationFrame(look);
    };
    raf = requestAnimationFrame(look);
    return () => { live = false; cancelAnimationFrame(raf); };
  }, []);

  useEffect(() => {
    if (!geo) return;
    Animated.sequence([
      Animated.timing(fly, { toValue: 1, duration: FLY_MS, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
      Animated.timing(flash, { toValue: 1, duration: FLASH_MS, easing: Easing.out(Easing.quad), useNativeDriver: true }),
    ]).start(({ finished }) => { if (finished) done.current(); });
  }, [geo, fly, flash]);

  if (!geo) return <View ref={root} pointerEvents="none" style={StyleSheet.absoluteFill} />;

  const { origin, to } = geo;
  const fx = from.x - origin.x, fy = from.y - origin.y;
  const dx = to.x + to.w / 2 - (from.x + from.w / 2);
  const dy = to.y + to.h / 2 - (from.y + from.h / 2);
  // Small enough to sit inside the square, whatever shape the receipt is.
  const end = Math.min(to.w / from.w, to.h / from.h) * 0.9;
  const cx = to.x - origin.x + to.w / 2, cy = to.y - origin.y + to.h / 2;

  return (
    <View ref={root} pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.View style={[s.flash, {
        left: cx - FLASH_SIZE / 2, top: cy - FLASH_SIZE / 2,
        // Two pulses where the receipt will live.
        opacity: flash.interpolate({ inputRange: [0, 0.1, 0.45, 0.55, 1], outputRange: [0, 1, 0.15, 0.9, 0] }),
        transform: [{ scale: flash.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.5, 1.3, 1.7] }) }],
      }]} />
      <Animated.View style={[s.photo, {
        left: fx, top: fy, width: from.w, height: from.h,
        // The photo gives way to the thumbnail over the first part of the flash.
        opacity: flash.interpolate({ inputRange: [0, 0.3], outputRange: [1, 0], extrapolate: 'clamp' }),
        transform: [
          { translateX: fly.interpolate({ inputRange: [0, 1], outputRange: [0, dx] }) },
          { translateY: fly.interpolate({ inputRange: [0, 1], outputRange: [0, dy] }) },
          { scale: fly.interpolate({ inputRange: [0, 1], outputRange: [1, end] }) },
        ],
      }]}>
        <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="stretch" />
      </Animated.View>
      <Animated.View style={[s.icon, {
        left: cx - to.w / 2, top: cy - to.h / 2, width: to.w, height: to.h,
        opacity: flash.interpolate({ inputRange: [0, 0.2, 0.5], outputRange: [0, 0, 1], extrapolate: 'clamp' }),
        transform: [{ scale: flash.interpolate({ inputRange: [0, 0.2, 0.5, 1], outputRange: [0.8, 0.8, 1.15, 1], extrapolate: 'clamp' }) }],
      }]}>
        <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
      </Animated.View>
    </View>
  );
}

const s = StyleSheet.create({
  // The same square, stroke and corners as the receipt button, so it hands over without a change.
  icon: { position: 'absolute', overflow: 'hidden', borderWidth: 2, borderColor: C.text, borderRadius: 6, backgroundColor: C.white },
  photo: { position: 'absolute', borderRadius: 4, overflow: 'hidden' },
  flash: { position: 'absolute', width: FLASH_SIZE, height: FLASH_SIZE, borderRadius: FLASH_SIZE / 2, backgroundColor: C.yellow },
});
