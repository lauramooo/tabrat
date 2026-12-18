import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { PressBtn } from '@/components/PressBtn';
import { C } from '@/constants/colors';
import { SMALL_HEIGHT } from '@/constants/spacing';
import { selectionHaptic } from '@/utils/haptics';
import { XMark } from './CircleButtons';
import { Text } from './Text';

/**
 * A chip that's already been added (a voucher, someone treated, an item's add-on): its own colour, tap
 * the label to change it, tap the × to take it off. `dashed` draws its outline dotted like the chips that add one;
 * with no `color` it's the plain dotted chip, no fill.
 */
export function RemovableChip({ label, badge, icon, color, fill, dashed, onPress, onRemove }: {
  label: string; /** A small chip inside this one, after the label: what it adds to the price. */ badge?: string; icon?: ReactNode; color?: string; fill?: string; dashed?: boolean; onPress?: () => void; onRemove: () => void;
}) {
  return (
    <View style={[s.chip, { borderColor: color ?? C.textDim, backgroundColor: fill }, dashed && s.dashed]}>
      <PressBtn style={s.body} activeOpacity={0.7} noShadow disabled={!onPress} onPress={() => { selectionHaptic(); onPress?.(); }}>
        {icon}
        <Text style={s.text} numberOfLines={1}>{label}</Text>
        {!!badge && <View style={s.badge}><Text style={s.badgeText}>{badge}</Text></View>}
      </PressBtn>
      <PressBtn style={s.x} activeOpacity={0.7} noShadow hitSlop={8} accessibilityLabel={`Remove ${label}`} onPress={() => { selectionHaptic(); onRemove(); }}>
        <XMark color={C.text} />
      </PressBtn>
    </View>
  );
}

const s = StyleSheet.create({
  chip: { flexDirection: 'row', alignItems: 'center', borderRadius: 999, borderWidth: 1.5, maxWidth: '100%' },
  dashed: { borderStyle: 'dashed' },
  body: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingLeft: 13, height: SMALL_HEIGHT - 3, flexShrink: 1 },
  x: { paddingHorizontal: 11, height: SMALL_HEIGHT - 3, justifyContent: 'center' },
  badge: { borderRadius: 999, borderWidth: 1.5, borderColor: C.homeBg, backgroundColor: C.blueSoft, paddingHorizontal: 7, flexShrink: 0 },
  badgeText: { color: C.homeFg, fontFamily: 'Poppins_600SemiBold', fontSize: 11 },
  text: { color: C.text, fontFamily: 'Poppins_600SemiBold', fontSize: 13, flexShrink: 1 },
});
