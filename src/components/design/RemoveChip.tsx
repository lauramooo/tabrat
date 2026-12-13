import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { XMarkIcon } from '@/components/FigmaIcons';
import { PressBtn } from '@/components/PressBtn';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { lightHaptic } from '@/utils/haptics';
import { Text } from './Text';

/** The red "× Remove" chip that takes an expense's receipt photo off. */
export function RemoveChip({ onPress, style }: { onPress: () => void; style?: StyleProp<ViewStyle> }) {
  return (
    <PressBtn style={[s.chip, style]} onPress={() => { lightHaptic(); onPress(); }} hitSlop={8} accessibilityLabel="Remove photo">
      <XMarkIcon size={13} color={C.white} />
      <Text style={s.label}>Remove</Text>
    </PressBtn>
  );
}

const s = StyleSheet.create({
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: C.error, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  label: { ...Type.pillLabel, color: C.white },
});
