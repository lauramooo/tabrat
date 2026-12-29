import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { PressBtn } from '@/components/PressBtn';
import { C } from '@/constants/colors';
import { Radius, SMALL_HEIGHT, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { selectionHaptic } from '@/utils/haptics';
import { Text } from './Text';

const HEIGHT = 50;
const INSET = 4;
const SLIDE_MS = 200;

/**
 * A full-width toggle between two or more options (Profile's My code | Scan): a track in the card grey with the
 * chosen option's black pill sliding under its label. `compact` is the small one beside a heading (the games'
 * Leaderboard): a chip's height, as wide as its labels, on the beige track.
 */
export function SegmentedToggle<K extends string>({ options, value, onChange, compact }: {
  options: { key: K; label: string }[];
  value: K;
  onChange: (key: K) => void;
  compact?: boolean;
}) {
  const [width, setWidth] = useState(0);
  const index = Math.max(0, options.findIndex((o) => o.key === value));
  const [pos] = useState(() => new Animated.Value(index));
  useEffect(() => {
    Animated.timing(pos, { toValue: index, duration: SLIDE_MS, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [index, pos]);
  const segment = width > 0 ? (width - INSET * 2) / options.length : 0;

  return (
    <View style={[s.track, compact && s.compactTrack]} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {segment > 0 && (
        <Animated.View style={[s.pill, { width: segment, transform: [{ translateX: Animated.multiply(pos, segment) }] }]} />
      )}
      {options.map((o) => {
        const active = o.key === value;
        return (
          <PressBtn key={o.key} style={[s.option, compact && s.compactOption]} activeOpacity={1} accessibilityRole="tab" accessibilityState={{ selected: active }}
            onPress={() => { if (!active) { selectionHaptic(); onChange(o.key); } }}>
            <Text style={[s.label, compact && s.compactLabel, { color: active ? C.white : C.text }]} numberOfLines={1}>{o.label}</Text>
          </PressBtn>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  track: { flexDirection: 'row', alignSelf: 'stretch', height: HEIGHT, padding: INSET, borderRadius: Radius.pill, backgroundColor: C.card },
  pill: { position: 'absolute', top: INSET, bottom: INSET, left: INSET, borderRadius: Radius.pill, backgroundColor: C.text },
  option: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  label: { ...Type.cardTitle },
  // Every option as wide as the widest label needs, so the pill slides by equal steps.
  compactTrack: { alignSelf: 'auto', height: SMALL_HEIGHT, backgroundColor: C.card },
  compactOption: { width: 74, flex: 0, paddingHorizontal: Spacing.xs },
  compactLabel: { ...Type.caption, fontFamily: Type.pillLabel.fontFamily },
});
