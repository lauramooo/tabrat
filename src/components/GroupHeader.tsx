import { StyleSheet, View } from 'react-native';

import { Chevron } from '@/components/design';
import { Text } from '@/components/design/Text';
import { Type } from '@/constants/typography';

// "‹ Oct 2026 ›" — a home's month picker, shown on the cover on both its tabs.
export function HeaderMonthPicker({ label, onPrev, onNext, nextDisabled, color }: {
  label: string; onPrev: () => void; onNext: () => void; nextDisabled?: boolean;
  /** The text on the cover's color (dark) or photo (light), as a trip's dates are drawn. */
  color: string;
}) {
  return (
    <View style={s.monthRow}>
      <Chevron direction="left" color={color} accessibilityLabel="Previous" onPress={onPrev} />
      <Text style={[s.date, { color }]}>{label}</Text>
      <Chevron direction="right" color={color} accessibilityLabel="Next" onPress={onNext}
        disabled={nextDisabled} style={nextDisabled && { opacity: 0.35 }} />
    </View>
  );
}

const s = StyleSheet.create({
  // The cover's date line (GroupCover's).
  date: { ...Type.caption },
  monthRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
