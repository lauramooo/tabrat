import { StyleSheet, View } from 'react-native';

import { CircleIconButton } from '@/components/design';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';

// "‹ Oct 2026 ›" — a home's month picker, shown on the cover on both its tabs.
export function HeaderMonthPicker({ label, onPrev, onNext, nextDisabled }: {
  label: string; onPrev: () => void; onNext: () => void; nextDisabled?: boolean;
}) {
  return (
    <View style={s.monthRow}>
      <CircleIconButton variant="back" size={20} color={C.primary} onPress={onPrev} hitSlop={10} />
      <Text style={s.date}>{label}</Text>
      <CircleIconButton variant="back" size={20} color={nextDisabled ? C.textDim : C.primary} onPress={onNext}
        disabled={nextDisabled} hitSlop={10} style={{ transform: [{ rotate: '180deg' }] }} />
    </View>
  );
}

const s = StyleSheet.create({
  date: { ...Type.cardDesc, color: C.textSub },
  monthRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
