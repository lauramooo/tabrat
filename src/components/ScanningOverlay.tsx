import { useEffect, useRef, useState } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import { Animated, Easing, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { CHEESE, CHEESE_RATIO } from '@/components/AppTitle';
import { ScissorIcon } from '@/components/FigmaIcons';
import { CheckMark } from '@/components/design/CircleButtons';
import { ReadingRat } from '@/components/ReadingRat';
import { PressBtn } from '@/components/PressBtn';
import { fmt } from '@/utils/calculator';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { Text } from '@/components/design/Text';

const CARD_W = 230;
// Web has no native animation driver — passing useNativeDriver there just prints a warning
// every time, so it's only enabled on native platforms where it actually does something.
const NATIVE_DRIVER = Platform.OS !== 'web';

export function ScissorAnimation({ label }: { label?: string }) {
  const anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(anim, { toValue: 1, duration: 1700, useNativeDriver: NATIVE_DRIVER }),
        Animated.delay(220),
        Animated.timing(anim, { toValue: 0, duration: 0, useNativeDriver: NATIVE_DRIVER }),
        Animated.delay(380),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, []);

  const scissorsX = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [-55, CARD_W + 15],
  });

  return (
    <>
      <View style={s.card}>
        <View style={[s.bar, { width: '52%', height: 11, alignSelf: 'center', marginBottom: 8 }]} />
        <View style={s.line} />
        <View style={[s.line, { width: '78%' }]} />
        <View style={s.line} />
        <View style={[s.line, { width: '65%' }]} />
        <View style={s.cutZone}>
          <View style={s.dashes}>
            {Array.from({ length: 14 }).map((_, i) => (
              <View key={i} style={s.dash} />
            ))}
          </View>
          <Animated.View
            style={[s.scissors, { transform: [{ translateX: scissorsX }] }, { pointerEvents: 'none' }]}
          >
            <View style={s.scissorsIcon}>
              <ScissorIcon size={28} color={C.primary} />
            </View>
          </Animated.View>
        </View>
        <View style={[s.line, { width: '72%' }]} />
        <View style={s.line} />
        <View style={s.totalRow}>
          <View style={[s.bar, { width: 38 }]} />
          <View style={[s.bar, { width: 58, backgroundColor: C.primaryDim }]} />
        </View>
      </View>
      {label ? <Text style={s.label}>{label}</Text> : null}
    </>
  );
}

// What the rat is up to while a receipt is read. There's no real progress to report (a long
// multi-guest receipt takes 20-30s, see scan-receipt), so the line moves on every few seconds to
// show it isn't stuck, and stays on the last one.
const SCAN_TITLES = [
  'Your rat is reading the receipt…',
  'Sniffing out every item…',
  'Nibbling through the prices…',
  'Hunting for the tax and tip…',
  'This rat is checking every price…',
  'Long one! Your rat is still reading…',
  'Adding it all up, crumb by crumb…',
];
const SCAN_TITLE_MS = 4000;

const SCAN_LINE_H = 3;
const SCAN_GLOW_H = 28;
// Drawn at the scale of Home's balance card rat (RatPeekBodyArt at 150 wide): their eyes and heads
// come out the same size on screen.
const READING_RAT_W = 230;

/** A line item the scan has found so far. */
export type FoundItem = { name: string; price: number };

// One found item, sliding in as it's found.
function FoundChip({ item, currency }: { item: FoundItem; currency?: string }) {
  const show = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(show, { toValue: 1, duration: 260, easing: Easing.out(Easing.quad), useNativeDriver: NATIVE_DRIVER }).start();
  }, [show]);
  const translateX = show.interpolate({ inputRange: [0, 1], outputRange: [24, 0] });
  return (
    <Animated.View style={[s.foundChip, { opacity: show, transform: [{ translateX }] }]}>
      <CheckMark size="small" color={C.text} fillColor={C.successBg} />
      <Text style={s.foundName} numberOfLines={1}>{item.name}</Text>
      <Text style={s.foundPrice}>· {fmt(item.price, currency)}</Text>
    </Animated.View>
  );
}

// The scan line sweeping up and down its parent (which should clip), over the shrunken receipt.
export function ScanSweep({ height }: { height: number }) {
  const sweep = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(sweep, { toValue: 1, duration: 1500, useNativeDriver: NATIVE_DRIVER }),
        Animated.timing(sweep, { toValue: 0, duration: 1500, useNativeDriver: NATIVE_DRIVER }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [sweep]);
  const lineY = sweep.interpolate({ inputRange: [0, 1], outputRange: [0, Math.max(0, height - SCAN_LINE_H)] });
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Animated.View style={[s.scanLineWrap, { transform: [{ translateY: lineY }] }]}>
        <LinearGradient colors={[`${C.yellow}00`, `${C.yellow}55`]} style={s.scanGlow} />
        <View style={s.scanLine} />
        <LinearGradient colors={[`${C.yellow}55`, `${C.yellow}00`]} style={s.scanGlow} />
      </Animated.View>
    </View>
  );
}

/** Every item the scan has found so far, newest at the bottom, each sliding in as it's read. */
export function FoundList({ found, currency, bottomRoom = 0 }: { found: FoundItem[]; currency?: string; bottomRoom?: number }) {
  const ref = useRef<ScrollView>(null);
  // The top fade only comes in as rows scroll up under it, so the first row isn't faded.
  const [scrolled, setScrolled] = useState(0);
  return (
    <View style={s.foundScroll}>
      <ScrollView ref={ref} style={s.foundScroll} contentContainerStyle={[s.foundList, { paddingBottom: bottomRoom }]}
        onContentSizeChange={() => ref.current?.scrollToEnd({ animated: true })} showsVerticalScrollIndicator={false}
        scrollEventThrottle={16} onScroll={(e) => setScrolled(e.nativeEvent.contentOffset.y)}>
        {found.map((item, i) => <FoundChip key={i} item={item} currency={currency} />)}
      </ScrollView>
      {/* Rows fade out at both edges rather than being cut off. */}
      <LinearGradient pointerEvents="none" colors={[C.bg, `${C.bg}00`]} style={[s.fadeTop, { opacity: Math.min(1, Math.max(0, scrolled / FADE_H)) }]} />
      <LinearGradient pointerEvents="none" colors={[`${C.bg}00`, C.bg]} style={[s.fadeBottom, { height: Math.max(FADE_H, bottomRoom * 0.7) }]} />
    </View>
  );
}

/** The reading rat, pinned to the bottom right of whatever it's placed in. */
export function PinnedRat() {
  return (
    <View style={s.rat} pointerEvents="none">
      <ReadingRat width={READING_RAT_W} />
    </View>
  );
}

const CHEESE_H = 24;
const FADE_H = 28;

// Three cheeses hopping one after another: the loading line under the scan.
function CheeseLoader() {
  const hops = useRef([0, 1, 2].map(() => new Animated.Value(0))).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.stagger(140, hops.map((v) => Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: 260, easing: Easing.out(Easing.quad), useNativeDriver: NATIVE_DRIVER }),
        Animated.timing(v, { toValue: 0, duration: 320, easing: Easing.bounce, useNativeDriver: NATIVE_DRIVER }),
        Animated.delay(420),
      ]))),
    );
    loop.start();
    return () => loop.stop();
  }, [hops]);
  return (
    <View style={s.cheeseRow}>
      {hops.map((v, i) => (
        <Animated.Image
          key={i}
          source={CHEESE}
          resizeMode="contain"
          style={{ width: CHEESE_H * CHEESE_RATIO, height: CHEESE_H, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, -10] }) }] }}
        />
      ))}
    </View>
  );
}

/** Under the photo while it's scanned: what the rat is up to, and the cheese. */
export function ScanStatus({ align = 'center' }: { align?: 'center' | 'left' }) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setStep((n) => Math.min(n + 1, SCAN_TITLES.length - 1)), SCAN_TITLE_MS);
    return () => clearInterval(id);
  }, []);
  return (
    <View style={[s.status, align === 'left' && s.statusLeft]}>
      <Text style={[s.statusTitle, align === 'left' && s.statusTitleLeft]}>{SCAN_TITLES[step]}</Text>
      <CheeseLoader />
    </View>
  );
}

/**
 * Development only: a small dot that plays a scan of a receipt already on this device, to see the
 * scanning screen without scanning anything. Renders nothing in a real build.
 */
export function ScanPreviewDot({ onPress, style }: { onPress: () => void; style?: object }) {
  if (!__DEV__) return null;
  return <PressBtn onPress={onPress} hitSlop={12} noShadow style={[s.previewDot, style]} accessibilityLabel="Preview scanning" />;
}

const s = StyleSheet.create({
  scanLineWrap: { position: 'absolute', left: 0, right: 0, top: -SCAN_GLOW_H },
  scanGlow: { height: SCAN_GLOW_H },
  scanLine: {
    height: SCAN_LINE_H,
    backgroundColor: C.yellow,
    shadowColor: C.yellow,
    shadowOpacity: 0.9,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 0 },
  },
  foundScroll: { flex: 1 },
  fadeTop: { position: 'absolute', top: 0, left: 0, right: 0, height: FADE_H },
  fadeBottom: { position: 'absolute', bottom: 0, left: 0, right: 0 },
  foundList: { alignItems: 'flex-start', gap: 6, paddingTop: 16 },
  foundChip: {
    flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '100%',
    backgroundColor: C.bg, borderRadius: 999, borderWidth: 1.5, borderColor: C.text,
    paddingHorizontal: 10, paddingVertical: 5,
  },
  foundName: { flexShrink: 1, color: C.text, fontFamily: 'Poppins_600SemiBold', fontSize: 13 },
  foundPrice: { color: C.text, fontFamily: 'Poppins_600SemiBold', fontSize: 13 },
  rat: { position: 'absolute', right: -Spacing.screen / 2, bottom: -6 },
  status: { alignItems: 'center', gap: 10 },
  statusLeft: { alignItems: 'flex-start', flex: 1 },
  statusTitle: { ...Type.h3, color: C.text, textAlign: 'center' },
  statusTitleLeft: { textAlign: 'left' },
  cheeseRow: { flexDirection: 'row', gap: 6, height: CHEESE_H + 10, alignItems: 'flex-end' },
  previewDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: C.error },
  card: {
    width: CARD_W,
    backgroundColor: '#FFF',
    borderRadius: 14,
    padding: 22,
    gap: 10,
    overflow: 'visible',
  },
  bar: {
    height: 9,
    backgroundColor: '#E4E2DD',
    borderRadius: 5,
  },
  line: {
    height: 8,
    width: '100%',
    backgroundColor: '#EDECEA',
    borderRadius: 4,
  },
  cutZone: {
    height: 30,
    justifyContent: 'center',
    position: 'relative',
    marginVertical: 2,
    overflow: 'visible',
  },
  dashes: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  dash: {
    width: 8,
    height: 2.5,
    backgroundColor: C.primary,
    borderRadius: 1.5,
    opacity: 0.5,
  },
  scissors: {
    position: 'absolute',
    top: '50%',
    marginTop: -14,
    left: 0,
    zIndex: 10,
  },
  scissorsIcon: {
    transform: [{ rotate: '-90deg' }],
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  label: {
    color: C.textSub,
    ...Type.labelMedium,
    letterSpacing: 0.2,
  },
});
