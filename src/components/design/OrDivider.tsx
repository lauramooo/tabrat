import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { Text } from './Text';

/**
 * A line with a word in the middle — "—— OR ——" — between two ways to do the same thing (the Add expense sheet's
 * Scan receipt / Link a bill, Profile's scanner and its username search). `dark` draws it in black, for a coloured
 * card the light line would vanish on.
 */
export function OrDivider({ label = 'OR', dark, style }: { label?: string; dark?: boolean; style?: StyleProp<ViewStyle> }) {
  const color = dark ? C.text : C.border;
  return (
    <View style={[s.row, style]}>
      <View style={[s.line, { backgroundColor: color }]} />
      <Text style={[s.text, { color: dark ? C.text : C.textSub }]}>{label}</Text>
      <View style={[s.line, { backgroundColor: color }]} />
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  line: { flex: 1, height: StyleSheet.hairlineWidth },
  text: { ...Type.fieldLabel },
});
