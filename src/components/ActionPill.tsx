import { PressBtn } from '@/components/PressBtn';
import { Animated, StyleSheet, View } from 'react-native';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { toSentenceCase } from '@/utils/text';

export function ActionPill({ progress, iconNode, label, color, textColor = C.text, onPress }: {
  progress: Animated.AnimatedInterpolation<number>;
  iconNode: (color: string) => React.ReactNode;
  label: string;
  color: string;
  textColor?: string;
  onPress: () => void;
}) {
  // Swipeable's `progress` is driven by the native animation driver, which doesn't support
  // animating `width` — that interpolation silently never applies, so the pill was permanently
  // stuck at its width:36 starting value (a circle) instead of ever reaching the full pill shape.
  // So the pill is a fixed size and its label is always there, sliding in with it — it used to fade
  // in only once swiped nearly all the way across.
  return (
    <PressBtn style={s.wrap} onPress={onPress} activeOpacity={0.85} hitSlop={4}>
      <View style={[s.pill, { backgroundColor: color }]}>
        {iconNode(textColor)}
        <Text style={[s.label, { color: textColor }]} numberOfLines={1}>{toSentenceCase(label)}</Text>
      </View>
    </PressBtn>
  );
}

const s = StyleSheet.create({
  wrap: { width: 84, justifyContent: 'center', alignItems: 'center' },
  pill: { width: 80, height: 36, borderRadius: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 8, overflow: 'hidden' },
  label: { ...Type.pillLabel },
});
