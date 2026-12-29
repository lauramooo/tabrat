import type { ReactNode } from 'react';
import Animated, { Extrapolation, interpolate, useAnimatedStyle } from 'react-native-reanimated';
import { PersonChip } from '@/components/PersonChip';
import { ChipSize, Spacing } from '@/constants/spacing';
import { DottedChip } from './DottedChip';
import { SnapCarousel, useSnapDistance, type SnapCarouselHandle } from './SnapCarousel';

/** A chip out of focus is drawn at the small chip size (`ChipSize.sm`). */
const OUT_OF_FOCUS = ChipSize.sm.height / ChipSize.md.height;

/**
 * A chip in a snapping row of chips (`SnapCarousel`; the expense form's categories). In focus it's the picked chip,
 * as Assign draws a picked rat (`PersonChip`, filled with its palette colour, or `fill`) at the standard size; out of
 * focus it's a dashed chip at the small size, which taps to come into focus. It grows to full size gradually as it's
 * swiped into focus and shrinks as it leaves; it's laid out at full size throughout, so the row's snap points stay
 * put. A chip that only does something (Add new) is just never in focus.
 */
export function CarouselChip({ label, focused = false, index = 0, fill, icon, onPress }: {
  label: string;
  focused?: boolean;
  /** The palette colour it fills with in focus. */
  index?: number;
  /** In focus, this colour instead of the palette's (no category: the uncategorized grey). */
  fill?: string;
  icon?: ReactNode | ((pressed: boolean) => ReactNode);
  onPress: () => void;
}) {
  // How far from focus as the row moves; none for a chip outside the row's items, which is never in focus.
  const distance = useSnapDistance();
  const grow = useAnimatedStyle(() => ({
    transform: [{
      scale: distance
        ? interpolate(Math.abs(distance.get()), [0, 1], [1, OUT_OF_FOCUS], Extrapolation.CLAMP)
        : OUT_OF_FOCUS,
    }],
  }));
  return (
    <Animated.View style={grow}>
      {focused
        ? <PersonChip name={label} index={index} fill={fill} />
        : <DottedChip label={label} icon={icon} onPress={onPress} />}
    </Animated.View>
  );
}

/**
 * A snapping row of `CarouselChip`s — an expense's categories, a new group's kind. The chip in focus sits a little in
 * from the left (`CHIP_LEAD`), so with any but the first picked, the one before it still shows and the row reads as
 * scrolling both ways. The one place a chip row's lead and gap are set.
 */
export const CHIP_LEAD = Spacing.xxl;
const CHIP_GAP = Spacing.sm;

export function ChipCarousel({ children, end, initialIndex, onFocus, ref }: {
  children: ReactNode[];
  /** Closes the row without ever being in focus (Add new). */
  end?: ReactNode;
  initialIndex?: number;
  onFocus: (index: number) => void;
  ref?: React.Ref<SnapCarouselHandle>;
}) {
  return (
    <SnapCarousel ref={ref} lead={CHIP_LEAD} gap={CHIP_GAP} initialIndex={initialIndex} onFocus={onFocus} end={end}>
      {children}
    </SnapCarousel>
  );
}
