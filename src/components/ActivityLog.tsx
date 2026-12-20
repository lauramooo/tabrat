import { type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { PressBtn } from '@/components/PressBtn';
import { Section } from '@/components/design';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { selectionHaptic } from '@/utils/haptics';

export type ActivityEntry = {
  key: string;
  /** Who did it: their avatar (their photo, for the device's own user). */
  who?: { name: string; index: number };
  /** In place of `who`'s avatar, such as the badge of the trip or home it's about. */
  lead?: ReactNode;
  /** The sentence, with the names in bold. */
  parts: { t: string; bold?: boolean }[];
  /** Small grey print under the sentence. */
  sub?: string;
  date: string;
  /** Beside the date, such as the dot on something not seen yet. */
  right?: ReactNode;
  onPress?: () => void;
};

/**
 * A log of what's happened, newest first: a line per thing, the avatar of who did it (or the badge of
 * what it's about), the date at the right — plain rows, no cards. Under a rat's receipt on a bill or a
 * group, and the page behind Home's bell, so they all read the same.
 */
export function ActivityLog({ entries, label = 'ACTIVITY', style }: { entries: ActivityEntry[]; label?: string; style?: ComponentStyle }) {
  if (entries.length === 0) return null;
  return (
    <Section label={label} style={style}>
      {entries.map((e) => {
        const body = (
          <>
            {e.lead ?? (e.who && <Avatar name={e.who.name} index={e.who.index} size={24} twoLetter />)}
            <View style={s.words}>
              <Text style={s.text} numberOfLines={2}>
                {e.parts.map((p, i) => <Text key={i} style={p.bold ? s.bold : undefined}>{p.t}</Text>)}
              </Text>
              {!!e.sub && <Text style={s.sub} numberOfLines={1}>{e.sub}</Text>}
            </View>
            {!!e.date && <Text style={s.date}>{e.date}</Text>}
            {e.right}
          </>
        );
        return e.onPress ? (
          <PressBtn key={e.key} style={s.row} activeOpacity={0.6} noShadow onPress={() => { selectionHaptic(); e.onPress!(); }}>{body}</PressBtn>
        ) : (
          <View key={e.key} style={s.row}>{body}</View>
        );
      })}
    </Section>
  );
}

type ComponentStyle = React.ComponentProps<typeof Section>['style'];

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm + 2, paddingVertical: 8 },
  words: { flex: 1 },
  text: { fontFamily: 'Poppins_400Regular', fontSize: 15, color: C.text },
  bold: { fontFamily: 'Poppins_600SemiBold' },
  sub: { fontFamily: 'Poppins_400Regular', fontSize: 13, color: C.textSub },
  date: { fontFamily: 'Poppins_400Regular', fontSize: 13, color: C.textSub },
});
