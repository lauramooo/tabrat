import { StyleSheet } from 'react-native';
import { Card, STROKE_WIDTH } from './Card';
import { CopyFace } from './CopiedTag';
import { Text } from './Text';
import { C } from '@/constants/colors';
import { Radius, SMALL_HEIGHT, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';

// Every pill's height: the height of the app's small buttons and a little room round it.
export const MENU_PILL_HEIGHT = SMALL_HEIGHT + Spacing.xs * 2;
export const MENU_PILL_ICON = 16;

/**
 * One pill of a floating menu: an icon and a plain label, as wide as its text. The + button's menu
 * (Split a bill, Create a group) and the photo menu (Take photo, Upload photo) are stacks of these.
 * Also every button laid straight on a dimmed screen (a bill's receipt peek: See full bill, Settle) — with
 * `fill` C.overlayPill, so it stands out from the page under the dim rather than looking part of it.
 */
export function MenuPill({ label, icon, trailing, pressBorderColor, color = C.text, fill, copied, onPress }: {
  label: string; icon?: React.ReactNode; pressBorderColor: string;
  /** After the label: a receipt peek's More has its chevron here. */
  trailing?: React.ReactNode;
  /** The label's colour — C.error for a destructive one (Remove); give its icon the same. */
  color?: string;
  /** In place of the card colour: C.overlayPill for a button on a dimmed screen. */
  fill?: string;
  /** A copy pill (`useCopy`): given, it says just Copied! for a moment after a tap, keeping its size (`CopyFace`). */
  copied?: boolean;
  onPress: () => void;
}) {
  const face = (
    <>
      {icon}
      <Text style={[s.title, { color }]} numberOfLines={1}>{label}</Text>
      {trailing}
    </>
  );
  return (
    <Card padding={Spacing.xs} radius={Radius.pill} style={[s.pill, !!fill && { backgroundColor: fill }]} onPress={onPress} pressBorderColor={pressBorderColor}>
      {copied == null ? face : <CopyFace copied={copied} style={s.row} textStyle={s.title} border={STROKE_WIDTH}>{face}</CopyFace>}
    </Card>
  );
}

export const menuPillStyles = StyleSheet.create({
  title: { ...Type.cardDesc, color: C.text, flexShrink: 1 },
});

const s = StyleSheet.create({
  pill: { borderRadius: Radius.pill, minHeight: MENU_PILL_HEIGHT, paddingHorizontal: Spacing.lg },
  title: menuPillStyles.title,
  // As the card's own row (Card's row gap), for the copy pill's contents.
  row: { gap: Spacing.md },
});
