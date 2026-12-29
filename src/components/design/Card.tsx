import { useState } from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { RectButton } from 'react-native-gesture-handler';
import { C } from '@/constants/colors';
import { Radius, Spacing } from '@/constants/spacing';

export const STROKE_WIDTH = 2;

export function Card({
  padding = Spacing.md, radius = Radius.sm, row = true, style, children,
  onPress, onLongPress, pressBorderColor, strokeOver = false,
}: {
  padding?: number; radius?: number; row?: boolean;
  style?: StyleProp<ViewStyle>; children: React.ReactNode;
  onPress?: () => void; onLongPress?: () => void;
  /** Card is a passive View unless onPress is given. When pressed, shows a stroke in this color — pass the category's light/bg token (e.g. C.tripBg) per the "lighter color of the icon" rule. */
  pressBorderColor?: string;
  /** Draw the stroke over the content instead of as a border, so edge-to-edge content (a cover
   *  photo) reaches the card's edge instead of sitting inside a 2px ring of card color. */
  strokeOver?: boolean;
}) {
  const [pressed, setPressed] = useState(false);

  // Border width is constant (never 0→N) so toggling it never changes the card's box size —
  // only the color toggles between transparent and the stroke color. This is what prevents
  // content from shifting when the stroke appears on press.
  const stroke = {
    borderWidth: pressBorderColor ? STROKE_WIDTH : 0,
    borderColor: pressed && pressBorderColor ? pressBorderColor : 'transparent',
  };
  const cardStyle = [
    {
      backgroundColor: C.card, borderRadius: radius, padding,
      ...(row ? { flexDirection: 'row' as const, alignItems: 'center' as const, gap: Spacing.md } : null),
      ...(strokeOver ? null : stroke),
    },
    style,
  ];
  const content = strokeOver ? (
    <>
      {children}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius }, stroke]} />
    </>
  ) : children;

  if (!onPress) {
    return <View style={cardStyle}>{content}</View>;
  }

  return (
    <RectButton
      onPress={onPress}
      onLongPress={onLongPress}
      onActiveStateChange={setPressed}
      activeOpacity={0}
      underlayColor="transparent"
      style={cardStyle}
    >
      {content}
    </RectButton>
  );
}
