import { StyleSheet, View } from 'react-native';
import { ProgressBar } from 'react-native-paper';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { Text } from './Text';

/**
 * A progress bar with its two small muted captions over it (the type of the "more details" toggle):
 * Assign's items, the exact amounts of an expense, who covered a bill.
 */
export function ProgressSummary({ left, right, progress, over, style }: {
  left: string; right: string; progress: number; over?: boolean; style?: object;
}) {
  return (
    <View style={[s.wrap, style]}>
      <View style={s.header}>
        <Text style={s.text}>{left}</Text>
        <Text style={[s.text, over && { color: C.errorText }]}>{right}</Text>
      </View>
      <ProgressBar progress={Math.min(1, Math.max(0, progress))} color={over ? C.error : C.yellow} style={s.bar} />
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { gap: 8 },
  header: { flexDirection: 'row', justifyContent: 'space-between' },
  text: { ...Type.fieldLabel, color: C.textSub, textTransform: 'uppercase' },
  bar: { height: 6, borderRadius: 3, backgroundColor: C.border },
});
