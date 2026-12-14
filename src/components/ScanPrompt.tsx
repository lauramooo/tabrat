import { PlusButton } from '@/components/design/CircleButtons';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { PressBtn } from '@/components/PressBtn';
import { CameraIcon } from '@/components/FigmaIcons';
import { ReadingRat } from '@/components/ReadingRat';
import { Button, ChevronSize } from '@/components/design';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Radius, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';

export type ScanPhase = 'prompt' | 'folding' | 'manual';

const RAT_W = 250;
const FADE_MS = 220;
const STROKE = 2;
const INSET_BIG = 18;

/**
 * The Items tab's scan card: big while a bill has nothing on it, with the rat peeking in. "Add items
 * myself" (`phase` 'folding') fades it away and `onFolded` is called as it's gone; scanning a receipt
 * again is done from the receipt button, not from here.
 */
export function ScanCard({ phase, onPress, onFolded }: {
  phase: ScanPhase;
  onPress: () => void;
  onFolded: () => void;
}) {
  const fade = useRef(new Animated.Value(1)).current;
  const [pressed, setPressed] = useState(false);
  const folded = useRef(onFolded);
  folded.current = onFolded;

  useEffect(() => {
    if (phase === 'folding') {
      Animated.timing(fade, { toValue: 0, duration: FADE_MS, easing: Easing.out(Easing.quad), useNativeDriver: false })
        .start(({ finished }) => { if (finished) folded.current(); });
    } else {
      fade.stopAnimation();
      fade.setValue(1);
    }
  }, [phase, fade]);

  return (
    <Animated.View style={[s.card, { flex: 1, opacity: fade, borderColor: C.text }, pressed && { backgroundColor: C.yellowSoft }]}>
      <PressBtn style={s.press} onPress={onPress} onPressIn={() => setPressed(true)} onPressOut={() => setPressed(false)}
        activeOpacity={1} accessibilityLabel="Scan the receipt" />

      <View style={s.big} pointerEvents="none">
        <Text style={s.title}>{'Add the\nreceipt'}</Text>
        <Text style={s.sub}>{'Snap or upload a photo and\nthe rat will read it'}</Text>
        {/* The same button as Send reminder on Home's balance card, minus its chevron. */}
        <Button variant="black" size="small" label="Add receipt" style={s.chip} onPress={onPress}
          icon={<CameraIcon color={C.white} size={ChevronSize.medium} />} />
      </View>
      {/* Cropped by the card's edge, as if it's climbing in. */}
      <View style={s.rat} pointerEvents="none">
        <ReadingRat width={RAT_W} still />
      </View>
    </Animated.View>
  );
}

/** Under the big card: the other way in. Fades as the card goes, since it has nowhere to be after. */
export function AddItemsMyself({ folding, onPress }: { folding: boolean; onPress: () => void }) {
  const opacity = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (folding) Animated.timing(opacity, { toValue: 0, duration: FADE_MS, useNativeDriver: false }).start();
  }, [folding, opacity]);
  return (
    <Animated.View style={[s.manualWrap, { opacity }]} pointerEvents={folding ? 'none' : 'auto'}>
      <Text style={s.or}>OR</Text>
      <Button variant="secondary" size="big" label="Add items myself" icon={<PlusButton color={C.text} />} onPress={onPress} />
    </Animated.View>
  );
}

const s = StyleSheet.create({
  // The page's own side margins and top margin, wherever the card is.
  card: {
    marginHorizontal: Spacing.screen, marginTop: 8, overflow: 'hidden',
    backgroundColor: C.yellow, borderWidth: STROKE, borderRadius: Radius.xl,
  },
  press: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  big: { position: 'absolute', top: INSET_BIG, left: INSET_BIG, right: INSET_BIG, gap: 2 },
  title: { ...Type.display, color: C.text, lineHeight: 38 },
  // Darker than textSub, but still a step down from the title: the text colour, eased back.
  sub: { ...Type.cardDesc, color: C.text, opacity: 0.75, marginTop: Spacing.sm },
  chip: { alignSelf: 'flex-start', marginTop: Spacing.lg },
  rat: { position: 'absolute', right: -40, bottom: -24 },
  or: { ...Type.pillLabel, color: C.textSub, textAlign: 'center', marginBottom: Spacing.sm },
  manualWrap: { paddingHorizontal: Spacing.screen, paddingTop: Spacing.md, paddingBottom: Spacing.lg },
});
