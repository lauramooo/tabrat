import { View } from 'react-native';
import { BackCircleIcon, ChevronDownCircleIcon, ChevronUpCircleIcon } from '@/components/FigmaIcons';
import { PressBtn } from '@/components/PressBtn';
import { C } from '@/constants/colors';

/** The app's three chevron sizes. */
export const ChevronSize = {
  /** The back button at the top of a page (CircleIconButton). */
  large: 28,
  /** Dropdowns, fields, expanders, prev/next arrows and the Next button. */
  medium: 20,
  /** Beside muted text, e.g. "Show settled" or "Was any of this a gift?". */
  small: 15,
} as const;
export type ChevronSizeName = 'medium' | 'small';

/**
 * The forward chevron at the end of a black button (Next, Get started): light on the black, and
 * while the button is held a yellow fill with a black stroke (never a light one against the yellow). Pass as the button's icon function:
 * `icon={(pressed) => <NextChevron pressed={pressed} />}` with `iconRight`.
 */
export function NextChevron({ pressed }: { pressed: boolean }) {
  return (
    <View style={{ transform: [{ rotate: '180deg' }] }}>
      <BackCircleIcon size={ChevronSize.medium} color={pressed ? C.text : C.bg} filled={pressed} fillColor={C.yellow} />
    </View>
  );
}

export type ChevronDirection = 'up' | 'down' | 'left' | 'right';

/**
 * The app's one chevron. It fills yellow while it's pressed. When the chevron sits inside a larger
 * pressable row, give it that row's press state: PressBtn is a Pressable, so its children can be a
 * function, `{({ pressed }) => <>… <Chevron open={open} pressed={pressed} /></>}`.
 * `open` picks the up (open) or down (closed) chevron for a dropdown; `direction` overrides it.
 */
export function Chevron({ open, direction, pressed = false, color = C.text, size = 'medium', restFill }: {
  open?: boolean; direction?: ChevronDirection; pressed?: boolean; color?: string; size?: ChevronSizeName;
  /** A fill it keeps while not pressed (white on a coloured card); pressed it's still yellow. */
  restFill?: string;
}) {
  const dir = direction ?? (open ? 'up' : 'down');
  const props = { color, size: ChevronSize[size], filled: pressed || !!restFill, fillColor: pressed ? C.yellow : restFill ?? C.yellow };
  // Left and right are the up and down chevrons turned a quarter, as the calendar has always drawn them.
  if (dir === 'left' || dir === 'right') {
    return (
      <View style={{ transform: [{ rotate: '-90deg' }] }}>
        {dir === 'left' ? <ChevronUpCircleIcon {...props} /> : <ChevronDownCircleIcon {...props} />}
      </View>
    );
  }
  return dir === 'up' ? <ChevronUpCircleIcon {...props} /> : <ChevronDownCircleIcon {...props} />;
}

/** A chevron that is its own button, e.g. the toggle at the end of a search field. */
export function ChevronButton({ onPress, hitSlop = 8, accessibilityLabel, style, ...chevron }: {
  onPress: () => void; hitSlop?: number; accessibilityLabel?: string; style?: any;
  open?: boolean; direction?: ChevronDirection; color?: string; size?: ChevronSizeName;
}) {
  return (
    <PressBtn onPress={onPress} hitSlop={hitSlop} activeOpacity={1} noShadow accessibilityLabel={accessibilityLabel} style={style}>
      {({ pressed }: { pressed: boolean }) => <Chevron {...chevron} pressed={pressed} />}
    </PressBtn>
  );
}
