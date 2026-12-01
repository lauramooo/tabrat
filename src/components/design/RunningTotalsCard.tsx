import { StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/Avatar';
import { PressBtn } from '@/components/PressBtn';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { fmt } from '@/utils/calculator';
import { Card } from './Card';
import { Divider } from './Divider';
import { Text } from './Text';

/**
 * The avatar + name + amount list shown under "RUNNING TOTALS" — one canonical version so a
 * style change (trip/[id].tsx is the reference) applies to every screen that uses it.
 */
export function RunningTotalsCard({ people, currency, onPressPerson }: {
  people: { name: string; amount: number }[];
  currency?: string;
  /** Tap a row — opens that person's statement (the pay modal) on trips/homes. */
  onPressPerson?: (name: string) => void;
}) {
  return (
    <Card padding={0} row={false} style={[s.card, { marginTop: 10 }]}>
      {people.map((p, i) => (
        <View key={p.name}>
          {i > 0 && <Divider />}
          <PressBtn style={s.row} onPress={onPressPerson && (() => onPressPerson(p.name))} disabled={!onPressPerson} activeOpacity={0.7} noShadow>
            <Avatar name={p.name} index={i} size={32} />
            <Text style={s.name}>{p.name}</Text>
            <Text style={s.amount}>{fmt(p.amount, currency)}</Text>
          </PressBtn>
        </View>
      ))}
    </Card>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: C.card, borderRadius: 10, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 10 },
  name: { flex: 1, ...Type.labelMedium, color: C.text },
  amount: { ...Type.cardTitle, color: C.text },
});
