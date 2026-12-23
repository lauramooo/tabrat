import { cloneElement, isValidElement, useState } from 'react';
import { StyleProp, ViewStyle } from 'react-native';
import { PressBtn } from '@/components/PressBtn';
import { C } from '@/constants/colors';
import { Radius, SMALL_HEIGHT, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { toSentenceCase } from '@/utils/text';
import { Chevron, CheckMark, PlusButton } from './CircleButtons';
import { useInFooter } from './FooterBar';
import { Text } from './Text';

export type ButtonVariant = 'primary' | 'black' | 'secondary' | 'tertiary' | 'filter' | 'filterWide' | 'destructive' | 'inactive';
export type ButtonSize = 'small' | 'big';

const BIG_HEIGHT = 54;

export function Button({
  variant, size = 'big', active = false, filled = false, label, icon, iconRight = false, onPress, disabled, style,
}: {
  variant: ButtonVariant; size?: ButtonSize; active?: boolean;
  /** A secondary button that rests on a gray fill instead of the page, for one that would blend into its background (a pop-up). */
  filled?: boolean;
  /** A function gets whether the button is held, to change the icon while it's pressed. */
  label: string; icon?: React.ReactNode | ((pressed: boolean) => React.ReactNode);
  /** Puts the icon after the label (e.g. a "next" arrow) instead of before it. */
  iconRight?: boolean;
  onPress?: () => void; disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const [pressed, setPressed] = useState(false);
  // A big primary button in a page's footer is black; anywhere else it keeps its yellow.
  const inFooter = useInFooter();
  const effectiveVariant: ButtonVariant = disabled ? 'inactive' : variant === 'primary' && size === 'big' && inFooter ? 'black' : variant;

  const container: ViewStyle = {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.sm,
  };
  const sizeStyle: ViewStyle =
    // Small buttons fit their label wherever they sit; `style` can move one (alignSelf), not widen it.
    size === 'small' ? { alignSelf: 'center', paddingHorizontal: 12, height: SMALL_HEIGHT, borderRadius: Radius.pill }
    : { alignSelf: 'stretch', height: BIG_HEIGHT, borderRadius: Radius.pill, paddingHorizontal: Spacing.md };

  let bg = 'transparent';
  let textColor: string = C.text;
  let borderWidth = 0;
  let borderColor: string = C.text;
  let bold = false;

  switch (effectiveVariant) {
    case 'primary':
      bg = pressed ? C.yellowPressed : C.yellow;
      borderWidth = 1.5;
      bold = pressed;
      break;
    case 'black':
      // Solid black with light text — a step forward (onboarding's Next).
      bg = C.text;
      textColor = C.bg;
      bold = pressed;
      break;
    case 'secondary':
      bg = pressed ? C.yellow : filled ? C.card : 'transparent';
      borderWidth = 1.5;
      bold = pressed;
      break;
    case 'tertiary':
      bold = pressed;
      break;
    case 'filter':
      bg = active ? C.text : C.card;
      textColor = active ? C.bg : C.text;
      break;
    case 'filterWide':
      bg = C.card;
      borderWidth = pressed ? 1.5 : 0;
      bold = pressed;
      break;
    case 'destructive':
      bg = pressed ? C.errorPressed : C.error;
      textColor = C.text;
      borderWidth = 1.5;
      break;
    case 'inactive':
      borderWidth = 1.5;
      borderColor = C.textDim;
      textColor = C.textDim;
      break;
  }

  const baseTextStyle = size === 'small' ? Type.pillLabel : Type.buttonLg;
  const iconSize = size === 'small' ? 13 : 16;

  const iconNode = typeof icon === 'function' ? icon(pressed) : icon;
  const isCircleControl = isValidElement(iconNode) && [Chevron, CheckMark, PlusButton].includes(iconNode.type as never);
  const iconEl = isValidElement(iconNode)
    ? cloneElement(iconNode as React.ReactElement<{ color?: string; size?: number; pressed?: boolean }>, {
        // The circle controls have their own sizes (medium, 20); the other icons are scaled to the button.
        ...(isCircleControl ? null : { size: iconSize }),
        // The circle controls (Chevron, PlusButton, CheckMark): the stroke stays as it is, the fill turns yellow while the button is held.
        pressed,
        ...(effectiveVariant === 'inactive' || (effectiveVariant === 'black' && (!pressed || !isCircleControl)) ? { color: textColor } : null),
      })
    : iconNode;

  return (
    <PressBtn
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      noShadow
      activeOpacity={1}
      disabled={disabled}
      hitSlop={size === 'small' ? 6 : undefined}
      style={[
        container, sizeStyle,
        // No label = an icon-only button: a circle, as tall as the pill.
        !label ? { paddingHorizontal: 0, alignSelf: 'auto', width: size === 'small' ? SMALL_HEIGHT : BIG_HEIGHT } : null,
        borderWidth ? { borderWidth, borderColor } : null,
        { backgroundColor: bg },
        style,
      ]}
    >
      {!iconRight && iconEl}
      {/* The pill has a fixed height, so a label can't wrap or grow unbounded with the system text
          size — side-by-side buttons on a small screen spilled their labels outside the pill. */}
      {!!label && <Text
        style={[baseTextStyle, { color: textColor, flexShrink: 1 }, bold && { fontFamily: 'Poppins_700Bold' }]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.7}
      >
        {toSentenceCase(label)}
      </Text>}
      {iconRight && iconEl}
    </PressBtn>
  );
}
