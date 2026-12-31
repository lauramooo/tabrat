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
 * A plain row on the page — no card — for a rat, a tab or a group: a big circle on the left (`RowBadge`, or a rat's or group's), the name (bold) over
 * a line about it ("3 tabs together", "Dec 5 · 4 rats"), and anything on the right. My rats, Home's tabs and All tabs,
 * so all three read the same. On the page's colour, so a swipe's pills stay hidden under it. Without `onPress` it's only
 * a row (an Activity row that goes nowhere). `titleLines` lets a title that's a whole sentence wrap; `plain`
 * is a title in the lighter line-item weight (an Activity row you've read).
 */
export function ListRow({ lead, title, titleLines = 1, plain, sub, right, onPress, onLongPress }: {
  lead: React.ReactNode; title: string; titleLines?: number; plain?: boolean; sub?: string; right?: React.ReactNode;
  onPress?: () => void; onLongPress?: () => void;
}) {
  const body = (
    <>
      {lead}
      <View style={s.text}>
        <Text style={[s.title, plain && s.plain]} numberOfLines={titleLines}>{title}</Text>
        {!!sub && <Text style={s.sub} numberOfLines={1}>{sub}</Text>}
      </View>
      {right}
    </>
  );
  if (!onPress) return <View style={s.row}>{body}</View>;
  return (
    <PressBtn noShadow activeOpacity={0.6} style={s.row}
      onPress={() => { selectionHaptic(); onPress(); }}
      onLongPress={onLongPress && (() => { lightHaptic(); onLongPress(); })}>
      {body}
    </PressBtn>
  );
}

/** A row's right side: an amount (bold, coloured or struck through as given) over what it is, in the row's own line style. */
export function ListRowFigure({ amount, caption, plain, amountStyle }: { amount?: string; caption?: string; plain?: boolean; amountStyle?: StyleProp<TextStyle> }) {
  return (
    <View style={s.right}>
      {!!amount && <Text style={[s.title, plain && s.plain, amountStyle]} numberOfLines={1}>{amount}</Text>}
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
  plain: { ...Type.lineItem },
  sub: { ...Type.cardDesc, color: C.textSub, marginTop: -2 },
  right: { alignItems: 'flex-end', gap: 2 },
  divider: { marginHorizontal: Spacing.screen },
});
