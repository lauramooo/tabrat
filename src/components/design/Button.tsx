import { cloneElement, isValidElement, useState } from 'react';
import { StyleProp, StyleSheet, TextStyle, ViewStyle } from 'react-native';
import { PressBtn } from '@/components/PressBtn';
import { C } from '@/constants/colors';
import { Radius, SMALL_HEIGHT, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { toSentenceCase } from '@/utils/text';
import { Chevron, CheckMark, PlusButton } from './CircleButtons';
import { CopyFace } from './CopiedTag';
import { useInFooter } from './FooterBar';
import { Text } from './Text';

export type ButtonVariant = 'primary' | 'black' | 'secondary' | 'tertiary' | 'filter' | 'filterWide' | 'destructive' | 'inactive';
export type ButtonSize = 'small' | 'big';

const BIG_HEIGHT = 54;

export function Button({
  variant, size = 'big', active = false, filled = false, label, keepCase = false, icon, iconRight = false, copied, onPress, disabled, onTint, style,
}: {
  variant: ButtonVariant; size?: ButtonSize; active?: boolean;
  /** A secondary button that rests on a gray fill instead of the page, for one that would blend into its background (a pop-up). */
  filled?: boolean;
  /** A function gets whether the button is held, to change the icon while it's pressed. */
  label: string; icon?: React.ReactNode | ((pressed: boolean) => React.ReactNode);
  /** The label as written, not sentence-cased (a currency code: "$ USD"). */
  keepCase?: boolean;
  /** Puts the icon after the label (e.g. a "next" arrow) instead of before it. */
  iconRight?: boolean;
  /** A copy button (`useCopy`): given, it says just Copied! for a moment after a tap, keeping its size (`CopyFace`). */
  copied?: boolean;
  onPress?: () => void; disabled?: boolean;
  /** On a coloured card: disabled, its stroke and label, one faint colour, take the card's tint, in place of the grey. */
  onTint?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const [pressed, setPressed] = useState(false);
  // A primary button is black when it's small (everywhere) or big in a page's footer; a big one anywhere else keeps its yellow.
  const inFooter = useInFooter();
  const effectiveVariant: ButtonVariant = disabled ? 'inactive' : variant === 'primary' && (size === 'small' || inFooter) ? 'black' : variant;
  const blackPress = effectiveVariant === 'secondary' && size === 'big' && inFooter;

  const container: ViewStyle = {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.sm,
  };
  const sizeStyle: ViewStyle =
    // Small buttons fit their label and sit on the right; `style` can move one (alignSelf), not widen it.
    // In a row beside something taller, pass `alignSelf: 'center'` to keep it level with it.
    size === 'small' ? { alignSelf: 'flex-end', paddingHorizontal: 12, height: SMALL_HEIGHT, borderRadius: Radius.pill }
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
      // A big one in a page's footer goes black while held, like the footer's primary; anywhere else, yellow.
      bg = pressed ? (blackPress ? C.text : C.yellow) : filled ? C.card : 'transparent';
      if (pressed && blackPress) textColor = C.bg;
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
      borderColor = onTint ? C.disabledTint : C.textDim;
      textColor = onTint ? C.disabledTint : C.textDim;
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
        ...(effectiveVariant === 'inactive' || (effectiveVariant === 'black' && (!pressed || !isCircleControl)) || (blackPress && pressed && !isCircleControl) ? { color: textColor } : null),
      })
    : iconNode;
  const face = <ButtonFace iconEl={iconEl} iconRight={iconRight} label={label} keepCase={keepCase} textStyle={[baseTextStyle, { color: textColor }]} bold={bold} />;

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
      {copied == null ? face : <CopyFace copied={copied} style={s.copyRow} textStyle={baseTextStyle} border={borderWidth}>{face}</CopyFace>}
    </PressBtn>
  );
}

function ButtonFace({ iconEl, iconRight, label, keepCase, textStyle, bold }: {
  iconEl: React.ReactNode; iconRight: boolean; label: string; keepCase: boolean; textStyle: StyleProp<TextStyle>; bold: boolean;
}) {
  return (
    <>
      {!iconRight && iconEl}
      {/* The pill has a fixed height, so a label can't wrap or grow unbounded with the system text
          size — side-by-side buttons on a small screen spilled their labels outside the pill. */}
      {!!label && <Text
        style={[textStyle, { flexShrink: 1 }, bold && { fontFamily: 'Poppins_700Bold' }]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.7}
      >
        {keepCase ? label : toSentenceCase(label)}
      </Text>}
      {iconRight && iconEl}
    </>
  );
}

const s = StyleSheet.create({
  // As the button's own row (its gap), for a copy button's contents.
  copyRow: { gap: Spacing.sm },
});
