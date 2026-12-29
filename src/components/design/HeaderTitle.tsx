import { Platform } from 'react-native';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { Spacing } from '@/constants/spacing';
import { modalTitleStyle } from './FullModal';
import { Text } from './Text';

/**
 * Between a header's left button (back, the bill's receipt) and its left-aligned title: the page margin, so a
 * title sits as far from its button as the button sits from the screen's edge.
 */
export const HEADER_TITLE_GAP = Spacing.screen;

// iOS lays a line shorter than the font's own (Poppins at 20: 30pt, the title's line: 24pt) with its descent
// at the bottom, so the capitals sit about 2pt above the line's middle — and above the buttons' centre. Nudged
// back down there. Android and the web share the spare room out evenly and need nothing.
const IOS_NUDGE = Platform.OS === 'ios' ? 2 : 0;

/** A left-aligned header's title (every page, a bill): `modalTitleStyle`, centred on the buttons beside it. */
export function HeaderTitle({ children }: { children: React.ReactNode }) {
  return (
    <Text style={[modalTitleStyle, { flexShrink: 1, transform: [{ translateY: IOS_NUDGE }] }]} numberOfLines={1}>
      {children}
    </Text>
  );
}

/**
 * The line under a header's title (a bill's date, a new group's dates): drawn under the bar, never in it, so the
 * title stays level with the buttons whatever it says. A blank line holds its place while there's nothing to say.
 */
export function HeaderSubtitle({ children }: { children?: string }) {
  return <Text style={{ ...Type.caption, color: C.textSub }} numberOfLines={1}>{children || ' '}</Text>;
}
