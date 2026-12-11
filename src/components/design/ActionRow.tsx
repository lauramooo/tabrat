import { StyleSheet, View } from 'react-native';
import { Card } from './Card';
import { IconBadge } from './IconBadge';
import { Text } from './Text';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';

/**
 * A row that starts something: a colored badge, a bold label and a muted line under it, stroked in
 * the badge's color while pressed. The + menu's "Split a bill" / "Create a group", and a group's
 * "Itemize a bill" / "Link a bill".
 */
export function ActionRow({ label, desc, badgeBg, icon, onPress }: {
  label: string; desc: string; badgeBg: string; icon: React.ReactNode; onPress: () => void;
}) {
  return (
    <Card style={s.row} onPress={onPress} pressBorderColor={badgeBg}>
      <IconBadge bg={badgeBg}>{icon}</IconBadge>
      <View style={{ flex: 1 }}>
        <Text style={s.label}>{label}</Text>
        <Text style={s.desc}>{desc}</Text>
      </View>
    </Card>
  );
}

const s = StyleSheet.create({
  row: { gap: 14, paddingVertical: 14, paddingHorizontal: 16, borderRadius: 14 },
  label: { ...Type.buttonLg, color: C.text },
  desc: { ...Type.cardDesc, color: C.textSub, marginTop: 2 },
});
