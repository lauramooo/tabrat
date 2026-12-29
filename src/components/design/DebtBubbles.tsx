import { StyleSheet, View } from 'react-native';

import { HouseholdAvatar } from '@/components/HouseholdAvatar';
import { C } from '@/constants/colors';

/** The two people in a debt or payment, as overlapping bubbles: who pays, then who gets paid (`fromAll` / `toAll`: everyone, when a side is a household). */
export function DebtBubbles({ from, to, fromAll = [from], toAll = [to], people, size = 36 }: { from: string; to: string; fromAll?: string[]; toAll?: string[]; people: string[]; size?: number }) {
  const index = (name: string) => people.indexOf(name);
  return (
    <View style={s.row}>
      <HouseholdAvatar names={fromAll} indexOf={index} size={size} />
      <View style={[s.second, { borderRadius: size / 2 + 2 }]}>
        <HouseholdAvatar names={toAll} indexOf={index} size={size} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  second: { marginLeft: -10, borderWidth: 2, borderColor: C.card },
});
