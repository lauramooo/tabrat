import { StyleSheet, View } from 'react-native';
import { PressBtn } from '@/components/PressBtn';
import { C } from '@/constants/colors';

// Every menu icon is drawn with this line weight, whatever its artboard.
const WEIGHT = 1.8;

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
export function IconMenu({ items, active, onSelect }: { items: IconMenuItem[]; active: string; onSelect: (key: string) => void }) {
  return (
    <View style={s.row}>
      <View style={s.bar}>
        {items.map(({ key, label, Icon, size, dim }) => {
          const isActive = key === active;
          const color = isActive ? C.primary : dim ? C.textDim : C.textSub;
          return (
            <PressBtn key={key} style={s.pill} accessibilityLabel={label} onPress={() => { if (!isActive) onSelect(key); }} activeOpacity={0.7}>
              <View style={s.icon}><Icon color={color} size={size} weight={WEIGHT} /></View>
              {/* Always there, so picking a tab never changes the bar's height. */}
              <View style={[s.indicator, !isActive && { opacity: 0 }]} />
            </PressBtn>
          );
        })}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', marginHorizontal: 16, marginTop: 8, marginBottom: 4 },
  bar: { flex: 1, flexDirection: 'row', backgroundColor: C.card, borderRadius: 999, padding: 4 },
  pill: { flex: 1, paddingVertical: 7, borderRadius: 999, alignItems: 'center', justifyContent: 'center', gap: 2 },
  // One height for every icon, so the marks under them line up whatever each icon's shape.
  icon: { height: 24, justifyContent: 'center' },
  indicator: { width: 14, height: 2, borderRadius: 999, backgroundColor: C.text, marginTop: 3 },
});
