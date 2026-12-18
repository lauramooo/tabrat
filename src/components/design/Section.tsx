import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { View } from 'react-native';
import { Spacing } from '@/constants/spacing';
import { FieldLabel } from './SectionLabel';

/**
 * A headed section: the small grey capitals with Spacing.section (24) above and Spacing.sm (8)
 * between it and what it holds. The one place that spacing is set, so every section heading on a
 * tab (Balances, Activity …) sits the same however it's reached. Put it in a list with no gap of its own.
 */
export function Section({ label, children, style }: { label: string; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ marginTop: Spacing.section }, style]}>
      <FieldLabel>{label}</FieldLabel>
      {children}
    </View>
  );
}
