import { StyleSheet, View } from 'react-native';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { Card } from './Card';
import { Text } from './Text';

/** Every list card is this tall, whatever is on its right (a chevron, a chip, a switch) and whether it can be tapped. */
export const LIST_CARD_HEIGHT = 68;

/**
 * The list-card pattern as one component: a badge on the left, a bold title over a muted line, and anything on the
 * right. One fixed height, so a column of them (Settings' rows) lines up evenly. `subMissing` turns the line red, for
 * something still to fill in ("Add your handle"). Tappable when given `onPress`, with the press stroke in
 * `pressBorderColor`.
 */
export function ListCard({ badge, title, sub, subMissing, right, onPress, pressBorderColor }: {
  badge: React.ReactNode; title: string; sub?: string; subMissing?: boolean; right?: React.ReactNode;
  onPress?: () => void; pressBorderColor?: string;
}) {
  return (
    <Card style={s.card} onPress={onPress} pressBorderColor={pressBorderColor}>
      {badge}
      <View style={s.text}>
        <Text style={s.title} numberOfLines={1}>{title}</Text>
        {!!sub && <Text style={[s.sub, subMissing && s.missing]} numberOfLines={1}>{sub}</Text>}
      </View>
      {right}
    </Card>
  );
}

const s = StyleSheet.create({
  // A fixed height (not padding) decides its size; the content sits centred in it.
  card: { height: LIST_CARD_HEIGHT, paddingVertical: 0 },
  text: { flex: 1, gap: 2 },
  title: { ...Type.cardTitle, color: C.text },
  sub: { ...Type.cardDesc, color: C.textSub, marginTop: -2 },
  // The deeper of the error reds, so it reads on the card's fill.
  missing: { color: C.errorPressed },
});

// Spacing between list cards in a column.
export const LIST_CARD_GAP = Spacing.sm;
