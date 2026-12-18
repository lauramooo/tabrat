import { StyleSheet, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { Section } from '@/components/design';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';

export type ActivityEntry = {
  key: string;
  /** Who did it: their avatar (their photo, for the device's own user). */
  who: { name: string; index: number };
  /** The sentence, with the names in bold. */
  parts: { t: string; bold?: boolean }[];
  date: string;
};

/** What has happened on a bill to the rat shown, newest first: a line per thing, the avatar of who did it, the date at the right. Sits under their receipt. */
export function ActivityLog({ entries }: { entries: ActivityEntry[] }) {
  if (entries.length === 0) return null;
  return (
    <Section label="ACTIVITY">
      {entries.map((e) => (
        <View key={e.key} style={s.row}>
          <Avatar name={e.who.name} index={e.who.index} size={24} twoLetter />
          <Text style={s.text} numberOfLines={2}>
            {e.parts.map((p, i) => <Text key={i} style={p.bold ? s.bold : undefined}>{p.t}</Text>)}
          </Text>
          {!!e.date && <Text style={s.date}>{e.date}</Text>}
        </View>
      ))}
    </Section>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm + 2, paddingVertical: 8 },
  text: { flex: 1, fontFamily: 'Poppins_400Regular', fontSize: 15, color: C.text },
  bold: { fontFamily: 'Poppins_600SemiBold' },
  date: { fontFamily: 'Poppins_400Regular', fontSize: 13, color: C.textSub },
});
