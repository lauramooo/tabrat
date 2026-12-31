import { IconBadge } from './IconBadge';

/** How big a `ListRow`'s circle is, whatever's in it: a rat's bubble, a group's photo or an icon. */
export const ROW_BADGE = 52;

/**
 * The circle on the left of a `ListRow`: a colour with its icon on it (a tab's receipt, a part of settings, an Activity
 * row). A rat's is their `Avatar`, a group's `GroupBadge`, both at `ROW_BADGE`. Always round, never a square tile.
 */
export function RowBadge({ Icon, bg, fg }: {
  Icon: (p: { color?: string; size?: number }) => React.ReactNode; bg: string; fg: string;
}) {
  return <IconBadge size={ROW_BADGE} bg={bg}><Icon color={fg} size={22} /></IconBadge>;
}
