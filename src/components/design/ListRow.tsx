import { Children, Fragment, isValidElement } from 'react';
import { StyleSheet, View, type StyleProp, type TextStyle } from 'react-native';
import { PressBtn } from '@/components/PressBtn';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { lightHaptic, selectionHaptic } from '@/utils/haptics';
import { Divider } from './Divider';
import { Text } from './Text';

/**
 * A plain row on the page — no card — for a rat, a tab or a group: a big bubble or tile on the left, the name (bold) over
 * a line about it ("3 tabs together", "Dec 5 · 4 rats"), and anything on the right. My rats, Home's tabs and All tabs,
 * so all three read the same. On the page's colour, so a swipe's pills stay hidden under it.
 */
export function ListRow({ lead, title, sub, right, onPress, onLongPress }: {
  lead: React.ReactNode; title: string; sub?: string; right?: React.ReactNode;
  onPress: () => void; onLongPress?: () => void;
}) {
  return (
    <PressBtn noShadow activeOpacity={0.6} style={s.row}
      onPress={() => { selectionHaptic(); onPress(); }}
      onLongPress={onLongPress && (() => { lightHaptic(); onLongPress(); })}>
      {lead}
      <View style={s.text}>
        <Text style={s.title} numberOfLines={1}>{title}</Text>
        {!!sub && <Text style={s.sub} numberOfLines={1}>{sub}</Text>}
      </View>
      {right}
    </PressBtn>
  );
}

/** A row's right side: an amount (bold, coloured or struck through as given) over what it is, in the row's own line style. */
export function ListRowFigure({ amount, caption, amountStyle }: { amount?: string; caption?: string; amountStyle?: StyleProp<TextStyle> }) {
  return (
    <View style={s.right}>
      {!!amount && <Text style={[s.title, amountStyle]} numberOfLines={1}>{amount}</Text>}
      {!!caption && <Text style={s.sub} numberOfLines={1}>{caption}</Text>}
    </View>
  );
}

/** `ListRow`s with a hairline between each two, inset to the page margins. */
export function ListRows({ children }: { children: React.ReactNode }) {
  const rows = Children.toArray(children);
  return (
    <>
      {rows.map((row, i) => (
        <Fragment key={isValidElement(row) && row.key != null ? row.key : i}>
          {i > 0 && <Divider style={s.divider} />}
          {row}
        </Fragment>
      ))}
    </>
  );
}

const s = StyleSheet.create({
  // Room above and below, so the lines between rows aren't tight against them.
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, backgroundColor: C.bg, paddingHorizontal: Spacing.screen, paddingVertical: Spacing.md },
  text: { flex: 1, gap: 2 },
  title: { ...Type.cardTitle, color: C.text },
  sub: { ...Type.cardDesc, color: C.textSub, marginTop: -2 },
  right: { alignItems: 'flex-end', gap: 2 },
  divider: { marginHorizontal: Spacing.screen },
});
