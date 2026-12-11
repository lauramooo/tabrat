import { useEffect, useRef } from 'react';
import { Animated, ScrollView, StyleProp, StyleSheet, useWindowDimensions, View, ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppSlogan, AppTitle, stackedTitleSize } from '@/components/AppTitle';
import { RatPeekBodyArt } from '@/components/FigmaIcons';
import { Button, NextChevron } from '@/components/design';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { mediumHaptic } from '@/utils/haptics';
import { Text } from '@/components/design/Text';

// The words under the slogan appear one after another from the top. While this is on they play on a
// loop (so the animation can be watched); turn it off and they play once, when the screen opens.
const LOOP_WORDS = true;
const WORD_STAGGER = 170;
const WORD_IN = 380;
const WORD_HOLD = 1400;
const WORD_OUT = 300;
const WORD_DROP = 14; // how far above its place each word starts

const WORDS = [
  { text: 'split', style: 'wordSplit' },
  { text: 'bills', style: 'wordBill' },
  { text: 'track', style: 'wordTrip' },
  { text: 'group', style: 'wordHome' },
  { text: 'expenses', style: 'wordExpense' },
] as const;

/** Each word fades and drops into place, top to bottom. */
function WelcomeWords({ style }: { style?: StyleProp<ViewStyle> }) {
  const progress = useRef(WORDS.map(() => new Animated.Value(0))).current;

  useEffect(() => {
    const reveal = Animated.stagger(
      WORD_STAGGER,
      progress.map((v) => Animated.timing(v, { toValue: 1, duration: WORD_IN, useNativeDriver: true })),
    );
    const clear = Animated.parallel(
      progress.map((v) => Animated.timing(v, { toValue: 0, duration: WORD_OUT, useNativeDriver: true })),
    );
    const run = LOOP_WORDS
      ? Animated.loop(Animated.sequence([reveal, Animated.delay(WORD_HOLD), clear, Animated.delay(250)]))
      : reveal;
    run.start();
    return () => run.stop();
  }, [progress]);

  return (
    <View style={style}>
      {WORDS.map((w, i) => (
        <Animated.View key={w.text} style={{
          opacity: progress[i],
          transform: [{ translateY: progress[i].interpolate({ inputRange: [0, 1], outputRange: [-WORD_DROP, 0] }) }],
        }}>
          <Text style={s[w.style]}>{w.text}</Text>
        </Animated.View>
      ))}
    </View>
  );
}

// How far the rat sits above the button.
const RAT_RISE = Spacing.xl;

// Shown once, before AuthGate, on a device that's never gotten past it: what the app is for and a
// way through to sign in/up. _layout.tsx persists "seen" so this never shows again.
export function WelcomeScreen({ onGetStarted }: { onGetStarted: () => void }) {
  const { width } = useWindowDimensions();
  const room = width - Spacing.screen * 2;
  const fs = stackedTitleSize(room);
  const ratW = Math.min(room * 0.48, 200);

  return (
    <SafeAreaView style={s.safe}>
      <ScrollView style={s.flex} contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
        {/* The title on two lines, with the slogan under it. */}
        <AppTitle stacked size={fs} />
        <AppSlogan style={{ textAlign: 'left' }} />

        <WelcomeWords style={s.words} />
      </ScrollView>

      {/* The same black button, in the same place, as onboarding's Next, with the rat peeking in from
          the screen's right edge just above it. */}
      <View style={s.footer}>
        <View pointerEvents="none" style={s.rat}>
          <RatPeekBodyArt width={ratW} color={C.text} fillColor={C.homeBg} paperColor={C.tripBg} eyeColor={C.white} />
        </View>
        <Button variant="black" size="big" iconRight label="Get started"
          onPress={() => { mediumHaptic(); onGetStarted(); }}
          icon={(pressed: boolean) => <NextChevron pressed={pressed} />} />
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  flex: { flex: 1 },
  // From the top of the page; scrolls if it doesn't fit.
  scroll: { flexGrow: 1, paddingHorizontal: Spacing.screen, paddingTop: Spacing.xxxl + Spacing.xl, paddingBottom: Spacing.xl },
  words: { marginTop: Spacing.xxxl },
  wordSplit: { ...Type.h3, color: C.text, textAlign: 'left', lineHeight: 26 },
  wordBill: { ...Type.h3, color: C.billBg, textAlign: 'left', lineHeight: 26 },
  wordTrip: { ...Type.h3, color: C.tripBg, textAlign: 'left', lineHeight: 26 },
  wordHome: { ...Type.h3, color: C.homeBg, textAlign: 'left', lineHeight: 26 },
  wordExpense: { ...Type.h3, color: C.yellow, textAlign: 'left', lineHeight: 26 },
  footer: { paddingHorizontal: Spacing.screen, paddingTop: Spacing.sm, paddingBottom: Spacing.xxl },
  // Its bottom a little above the footer's top edge, its right on the screen's.
  rat: { position: 'absolute', right: 0, bottom: '100%', marginBottom: RAT_RISE },
});
