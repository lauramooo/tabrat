import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import {  } from '@/components/FigmaIcons';
import { CheckMark } from '@/components/design/CircleButtons';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { fmt } from '@/utils/calculator';
import { balanceText, type ItemBalance } from '@/utils/useMyBalances';
import { Card } from './Card';

/**
 * The list row for a bill or a group: a badge or photo on the left, a small muted line over a bold
 * name, and a right column (an `ItemAmount` over the avatar strip). Home's bills and the Tabs page's
 * bills and groups all use this, so they stay the same shape.
 */
export function ItemCard({ badge, meta, title, titleLines = 1, plain, sub, closed, right, below, style, pressBorderColor, onPress, onLongPress }: {
  badge: React.ReactNode;
  meta?: string;
  title: string;
  /** How many lines the title may wrap to, for rows whose title is a sentence. */
  titleLines?: number;
  /** An unbolded title, such as for activity that isn't new. */
  plain?: boolean;
  /** Anything under the name, such as an avatar strip. */
  sub?: React.ReactNode;
  /** A paid/closed item: dimmed, with its amount struck through. */
  closed?: boolean;
  /** Unset for a row with nothing on the right (a group's "Itemize a bill" / "Link a bill"). */
  right?: React.ReactNode;
  /** Across the card's full width under the row, such as the + menu's tab code field. */
  below?: React.ReactNode;
  /** Such as a tinted fill in place of the card's own. */
  style?: StyleProp<ViewStyle>;
  pressBorderColor: string;
  /** Unset for a row that leads nowhere. */
  onPress?: () => void;
  onLongPress?: () => void;
}) {
  const row = (
    <>
      {badge}
      <View style={s.text}>
        {!!meta && <Text style={s.meta} numberOfLines={1}>{meta}</Text>}
        <Text style={[s.title, plain && s.plainTitle, closed && s.closedTitle]} numberOfLines={titleLines}>{title}</Text>
        {sub}
      </View>
      {right != null && <View style={s.right}>{right}</View>}
    </>
  );
  return (
    <Card style={[closed && s.closed, below != null && s.stack, style]} row={below == null}
      onPress={onPress} onLongPress={onLongPress} pressBorderColor={pressBorderColor}>
      {below == null ? row : <><View style={s.row}>{row}</View>{below}</>}
    </Card>
  );
}

/** A small muted line in an `ItemCard`'s right column, saying what the amount above it is. */
export function ItemCaption({ children, lines = 1 }: { children: string; lines?: number }) {
  return <Text style={s.meta} numberOfLines={lines}>{children}</Text>;
}

/** The amount in an `ItemCard`'s right column; a closed item shows a check and a struck-through amount. */
export function ItemAmount({ children, closed, color }: { children: string; closed?: boolean; color?: string }) {
  if (closed) {
    return (
      <View style={s.paidRow}>
        <CheckMark selected={false} color={C.success} />
        <Text style={s.paidText}>{children}</Text>
      </View>
    );
  }
  return <Text style={[s.total, color ? { color } : null]} numberOfLines={1}>{children}</Text>;
}

/**
 * An `ItemCard`'s right column for a bill or group: the user's own balance over what it is ("You owe",
 * "You're owed"). An item with nothing left to settle shows its total muted with a check and a line
 * through it, over "Settled".
 */
export function ItemBalanceCell({ balance, total, closed, currency }: {
  balance?: ItemBalance; total: number; closed?: boolean; currency?: string;
}) {
  const settled = (word: string) => (
    <>
      <ItemAmount closed>{fmt(total, currency)}</ItemAmount>
      <ItemCaption>{word}</ItemCaption>
    </>
  );
  if (closed || !balance) return settled('Settled');
  const { label, amount } = balanceText(balance);
  if (amount != null) {
    return (
      <>
        <ItemAmount color={balance.owe > 0.005 ? C.errorText : C.successText}>{fmt(amount, balance.currency)}</ItemAmount>
        <ItemCaption>{label}</ItemCaption>
      </>
    );
  }
  // Open but even: nothing to settle if there were expenses; with none yet there's no amount to show.
  return balance.expenses === 0 ? <ItemCaption>{label}</ItemCaption> : settled('Settled');
}

const s = StyleSheet.create({
  closed: { opacity: 0.5 },
  // Card's own row (its gap), with `below` under it.
  stack: { gap: Spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  text: { flex: 1, gap: 2 },
  meta: { ...Type.caption, color: C.textDim },
  title: { ...Type.pillLabel, color: C.text, flexShrink: 1 },
  plainTitle: { ...Type.cardDesc, color: C.textSub },
  closedTitle: { color: C.textDim },
  right: { alignItems: 'flex-end', gap: 2 },
  total: { ...Type.cardTitle, color: C.text },
  paidRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  paidText: { ...Type.cardTitle, color: C.textSub, textDecorationLine: 'line-through' },
});
