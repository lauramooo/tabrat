import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { PressBtn } from '@/components/PressBtn';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';

// Every menu icon is drawn with this line weight, whatever its artboard.
const WEIGHT = 1.8;
// The inset of the pills inside the bar — `s.bar`'s padding, named so the pill width can allow for it.
const BAR_PADDING = 4;

export type IconMenuItem = {
  key: string;
  label: string;
  Icon: React.ComponentType<{ color?: string; size?: number; weight?: number }>;
  /** Set per icon so they all look equally big (a wide, short one needs more width than a square one). */
  size: number;
  /** Greyed further — a step not reached yet. */
  dim?: boolean;
};

// The pill bar of icons under a header — a bill's steps.
export function IconMenu({ items, active, onSelect, progress }: {
  items: IconMenuItem[]; active: string; onSelect: (key: string) => void;
  /**
   * A swipe in progress across the page below, as a share of what it takes to change tab:
   * -1 … 1, positive towards the item on the left. The mark travels with it, so the bar moves
   * with the page instead of jumping once the swipe is over.
   */
  progress?: SharedValue<number>;
}) {
  // One pill's width, for how far the mark has to travel to reach its neighbour: the bar's inner
  // width (its padding sits on both sides) shared out between the items.
  const [pillWidth, setPillWidth] = useState(0);
  const activeIndex = items.findIndex((item) => item.key === active);

  const markStyle = useAnimatedStyle(() => {
    const p = progress ? progress.get() : 0;
    // Nothing to travel towards at either end of the bar.
    const deadEnd = (p > 0 && activeIndex <= 0) || (p < 0 && activeIndex >= items.length - 1);
    return { transform: [{ translateX: deadEnd ? 0 : -p * pillWidth }] };
  });

  return (
    <View style={s.row}>
      <View style={s.bar} onLayout={(e) => setPillWidth(Math.max(0, (e.nativeEvent.layout.width - BAR_PADDING * 2) / items.length))}>
        {items.map(({ key, label, Icon, size, dim }) => {
          const isActive = key === active;
          const color = isActive ? C.primary : dim ? C.textDim : C.textSub;
          return (
            <PressBtn key={key} style={s.pill} accessibilityLabel={label} onPress={() => { if (!isActive) onSelect(key); }} activeOpacity={0.7}>
              <View style={s.icon}><Icon color={color} size={size} weight={WEIGHT} /></View>
              {/* Always there, so picking a tab never changes the bar's height. */}
              {isActive
                ? <Animated.View style={[s.indicator, markStyle]} />
                : <View style={[s.indicator, { opacity: 0 }]} />}
            </PressBtn>
          );
        })}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', marginHorizontal: Spacing.screen, marginTop: 8, marginBottom: 4 },
  bar: { flex: 1, flexDirection: 'row', backgroundColor: C.card, borderRadius: 999, padding: BAR_PADDING },
  pill: { flex: 1, paddingVertical: 7, borderRadius: 999, alignItems: 'center', justifyContent: 'center', gap: 2 },
  // One height for every icon, so the marks under them line up whatever each icon's shape.
  icon: { height: 24, justifyContent: 'center' },
  indicator: { width: 14, height: 2, borderRadius: 999, backgroundColor: C.text, marginTop: 3 },
});
