import { StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/Avatar';
import { C } from '@/constants/colors';

/** The two people in a debt or payment, as overlapping bubbles: who pays, then who gets paid. */
export function DebtBubbles({ from, to, people, size = 36 }: { from: string; to: string; people: string[]; size?: number }) {
  const index = (name: string) => Math.max(people.indexOf(name), 0);
  return (
    <View style={s.row}>
      <Avatar name={from} index={index(from)} size={size} />
      <View style={[s.second, { borderRadius: size / 2 + 2 }]}>
        <Avatar name={to} index={index(to)} size={size} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  second: { marginLeft: -10, borderWidth: 2, borderColor: C.card },
});
