import { StyleProp, View, ViewStyle } from 'react-native';
import { CheckCircleIcon, ChevronDownCircleIcon, ChevronUpCircleIcon, CircleIcon, CloseCircleIcon, PlusCircleIcon, XMarkIcon } from '@/components/FigmaIcons';
import { PressBtn } from '@/components/PressBtn';
import { C } from '@/constants/colors';

/**
 * The app's one set of circle controls — three sizes (big, medium, small) and, beside them, the plain X. Nothing else
 * draws a chevron, a back arrow, a close X, a selection tick, an add plus or a remove X:
 *
 *  - `Chevron`: up, down, left, right. Back and next are left and right chevrons.
 *  - `CloseButton`: the X in a circle. Without `onPress` it is only drawn (a status mark).
 *  - `CheckMark`: the tick on a chosen option, a settled tick, or (`ring`) the empty ring of an unchosen one.
 *  - `PlusButton`: the plus in a circle, always medium.
 *  - `XMark`: the plain X with no circle, always the small size.
 * Each takes its colours as props (`color`, `restFill` / `fillColor`) to keep the look it has where it is used.
 */
export const ChevronSize = {
  /** A page's back button, and every modal's close button — anything not living inside another button. */
  big: 30,
  /** Inside a button, an input or a dropdown: Next, Get started, category and rat dropdowns, search fields, option ticks. */
  medium: 20,
  /** Beside muted text: "Show more details", the currency next to an amount. */
  small: 15,
} as const;
export type ChevronSizeName = keyof typeof ChevronSize;

/** A tap target of about 44 whatever the glyph's size. */
const slopFor = (px: number) => Math.max(8, Math.ceil((44 - px) / 2));

export type ChevronDirection = 'up' | 'down' | 'left' | 'right';

/**
 * The app's one chevron. It fills yellow while it's pressed.
 *  - Give it `onPress` and it is its own button (a back arrow, a field's toggle, a month arrow).
 *  - Without `onPress` it is only drawn, for a row that is the button: PressBtn is a Pressable, so its children can be
 *    a function, `{({ pressed }) => <>… <Chevron open={open} pressed={pressed} /></>}`.
 * `open` picks the up (open) or down (closed) chevron for a dropdown; `direction` overrides it, and a back button is
 * `direction="left"` at `size="big"`. `onDark` is for the end of a black button: light on the black, black on the yellow.
 */
export function Chevron({
  open, direction, pressed: pressedProp = false, onPress, onDark, color, size = 'medium', restFill,
  disabled, hitSlop, style, accessibilityLabel,
}: {
  open?: boolean; direction?: ChevronDirection; pressed?: boolean;
  onPress?: () => void; onDark?: boolean; color?: string; size?: ChevronSizeName;
  /** A fill it keeps while not pressed (white on a coloured card or a photo); pressed it's still yellow. */
  restFill?: string;
  disabled?: boolean; hitSlop?: number; style?: StyleProp<ViewStyle>; accessibilityLabel?: string;
}) {
  const dir = direction ?? (open ? 'up' : 'down');
  const px = ChevronSize[size];
  const draw = (pressed: boolean) => {
    const props = {
      // The one press rule for every circle control: only the fill turns yellow and the stroke is black (the only stroke
      // that isn't already is the light one on a black button, which goes black over the yellow).
      color: color ?? (onDark && !pressed ? C.bg : C.text),
      size: px, filled: pressed || !!restFill, fillColor: pressed ? C.yellow : restFill ?? C.yellow,
    };
    // Left and right are the up and down chevrons turned a quarter, as the calendar has always drawn them.
    if (dir === 'left' || dir === 'right') {
      return (
        <View style={{ transform: [{ rotate: '-90deg' }] }}>
          {dir === 'left' ? <ChevronUpCircleIcon {...props} /> : <ChevronDownCircleIcon {...props} />}
        </View>
      );
    }
    return dir === 'up' ? <ChevronUpCircleIcon {...props} /> : <ChevronDownCircleIcon {...props} />;
  };
  if (!onPress) return draw(pressedProp);
  return (
    <PressBtn
      onPress={onPress} disabled={disabled} noShadow activeOpacity={1} hitSlop={hitSlop ?? slopFor(px)}
      accessibilityLabel={accessibilityLabel} style={style}
    >
      {({ pressed }: { pressed: boolean }) => draw(pressed)}
    </PressBtn>
  );
}

/**
 * The app's one close button: a modal's close (the default, big), a pop-up's dismiss, or the clear X inside a field
 * (`size="medium"`). Yellow fill while it's held.
 */
export function CloseButton({
  size = 'big', color = C.text, restFill, onPress, disabled, hitSlop, style, accessibilityLabel = 'Close',
}: {
  size?: ChevronSizeName; color?: string;
  /** Fills the circle while not pressed (e.g. white over a photo); the yellow press fill still shows. */
  restFill?: string;
  onPress?: () => void; disabled?: boolean; hitSlop?: number; style?: StyleProp<ViewStyle>; accessibilityLabel?: string;
}) {
  const px = ChevronSize[size];
  // No onPress: a status mark (the red X beside a field's problem), drawn and not pressed.
  if (!onPress) return <CloseCircleIcon color={color} size={px} filled={!!restFill} fillColor={restFill ?? C.yellow} />;
  return (
    <PressBtn
      onPress={onPress} disabled={disabled} noShadow activeOpacity={1} hitSlop={hitSlop ?? slopFor(px)}
      accessibilityLabel={accessibilityLabel} style={style}
    >
      {({ pressed }: { pressed: boolean }) => (
        <CloseCircleIcon color={color} size={px} filled={pressed || !!restFill} fillColor={pressed ? C.yellow : restFill ?? C.yellow} />
      )}
    </PressBtn>
  );
}

/**
 * The app's one check: the tick on a chosen option (yellow-filled, `selected`), and the plain outlined tick for "settled"
 * and "done" (`selected={false}`, any `color`). `fillColor` is for a status mark with its own fill, e.g. the green tick
 * beside a validation message. `ring` is the empty ring of an option that isn't chosen, with no tick in it.
 */
export function CheckMark({ size = 'medium', selected = true, ring, color = C.text, fillColor = C.yellow, pressed }: {
  size?: ChevronSizeName; selected?: boolean; ring?: boolean; color?: string; fillColor?: string;
  /** Set by a Button that holds it as its icon: the tick keeps its stroke and fills yellow while the button is held. */
  pressed?: boolean;
}) {
  if (ring) return <CircleIcon size={ChevronSize[size]} color={color} />;
  return <CheckCircleIcon size={ChevronSize[size]} color={color} filled={selected || !!pressed} fillColor={fillColor} />;
}

/**
 * The app's one add: the plus in a circle, always medium (20). Give it `onPress` and it is its own button, filling
 * yellow while held; without, it is only drawn, as the icon of a Button or a row that is itself the button.
 */
export function PlusButton({ color = C.text, pressed: pressedProp = false, onPress, disabled, hitSlop, style, accessibilityLabel }: {
  color?: string;
  /** Set by a Button that holds it as its icon: the plus keeps its stroke and fills yellow while the button is held. */
  pressed?: boolean;
  onPress?: () => void; disabled?: boolean; hitSlop?: number; style?: StyleProp<ViewStyle>; accessibilityLabel?: string;
}) {
  const px = ChevronSize.medium;
  if (!onPress) return <PlusCircleIcon color={color} size={px} filled={pressedProp} fillColor={C.yellow} />;
  return (
    <PressBtn
      onPress={onPress} disabled={disabled} noShadow activeOpacity={1} hitSlop={hitSlop ?? slopFor(px)}
      accessibilityLabel={accessibilityLabel} style={style}
    >
      {({ pressed }: { pressed: boolean }) => (
        <PlusCircleIcon color={color} size={px} filled={pressed} fillColor={C.yellow} />
      )}
    </PressBtn>
  );
}

/** The plain X with no circle: a chip's remove, a row's delete. Always the small size (15). Drawn only, or its own button with `onPress`. */
export function XMark({ color = C.text, onPress, hitSlop = 10, style, accessibilityLabel }: {
  color?: string; onPress?: () => void; hitSlop?: number; style?: StyleProp<ViewStyle>; accessibilityLabel?: string;
}) {
  const px = ChevronSize.small;
  if (!onPress) return <XMarkIcon color={color} size={px} />;
  return (
    <PressBtn onPress={onPress} noShadow activeOpacity={0.6} hitSlop={hitSlop} accessibilityLabel={accessibilityLabel} style={style}>
      <XMarkIcon color={color} size={px} />
    </PressBtn>
  );
}
