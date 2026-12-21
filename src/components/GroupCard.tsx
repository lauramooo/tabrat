import { AvatarStrip } from '@/components/AvatarStrip';
import { HomeTypeIcon, TripTypeIcon } from '@/components/FigmaIcons';
import { IconBadge, ItemBalanceCell, ItemCard } from '@/components/design';
import { C } from '@/constants/colors';
import { fmtDateRange } from '@/utils/date';
import type { ItemBalance } from '@/utils/useMyBalances';
import type { SplitRecord, Trip } from '@/types';

/** A trip's dates as its row shows them (nothing for a trip with no start). */
export const tripDates = (t: Trip) => (t.startDate ? fmtDateRange(t.startDate, t.endDate) : '');

/** What a home has come to this calendar month. */
export function homeMonthTotal(history: SplitRecord[], homeId: string): number {
  const now = new Date();
  const key = `${now.getFullYear()}-${now.getMonth()}`;
  return history
    .filter((r) => r.homeId === homeId && `${new Date(r.date).getFullYear()}-${new Date(r.date).getMonth()}` === key)
    .reduce((sum, r) => sum + r.total, 0);
}

/**
 * A trip or home as a list row, in the bill row's shape: its photo (or the type's color and icon) on the left,
 * dates over the name over the group's rats, and your amount over what it is (you owe, you're owed, or the paid
 * total) on the right. One component for the Tabs page and anywhere else a group is shown as a card.
 */
export function GroupCard({ kind, title, dates, people, photoUri, balance, total, closed, right, onPress, onLongPress }: {
  kind: 'trip' | 'home';
  title: string; dates: string; people: string[]; photoUri?: string | null;
  /** Open groups show where the user stands; paid ones (and even ones) show the total instead. */
  balance?: ItemBalance; total: number;
  closed?: boolean;
  /** In place of where you stand: for a group you aren't on yet, which has no balance to show. */
  right?: React.ReactNode;
  /** Unset for a card that leads nowhere. */
  onPress?: () => void; onLongPress?: () => void;
}) {
  const [bg, fg] = kind === 'trip' ? [C.tripBg, C.tripFg] : [C.homeBg, C.homeFg];
  const Icon = kind === 'trip' ? TripTypeIcon : HomeTypeIcon;
  return (
    <ItemCard
      closed={closed}
      badge={<IconBadge bg={bg} photoUri={photoUri}><Icon color={fg} size={16} /></IconBadge>}
      meta={dates}
      title={title}
      sub={<AvatarStrip names={people} size={22} align="left" ringColor={C.card} />}
      right={right ?? <ItemBalanceCell balance={balance} total={total} closed={closed} currency={balance?.currency} />}
      pressBorderColor={bg}
      onPress={onPress}
      onLongPress={onLongPress}
    />
  );
}
