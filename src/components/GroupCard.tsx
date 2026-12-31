import { AvatarStrip } from '@/components/AvatarStrip';
import { GroupBadge } from '@/components/GroupArt';
import { ItemBalanceCell, ItemCard } from '@/components/design';
import { Badge } from '@/constants/spacing';
import { C } from '@/constants/colors';
import { fmtDateRange } from '@/utils/date';
import type { ItemBalance } from '@/utils/useMyBalances';
import type { GroupKind, GroupRatId, Home, SplitRecord, Trip } from '@/types';
import { groupLook } from '@/utils/groupKinds';

/** A trip's dates as its row shows them (nothing for a trip with no start). */
export const tripDates = (t: Trip) => (t.startDate ? fmtDateRange(t.startDate, t.endDate) : '');

/** What a home has come to this calendar month. */
export function homeMonthTotal(history: SplitRecord[], home: Home): number {
  const now = new Date();
  const key = `${now.getFullYear()}-${now.getMonth()}`;
  return history
    .filter((r) => r.homeId === home.id && `${new Date(r.date).getFullYear()}-${new Date(r.date).getMonth()}` === key)
    .reduce((sum, r) => sum + r.total, 0);
}

/**
 * A group as a list row, in the bill row's shape: its photo (or its kind's colour and picture) on the left,
 * dates over the name over the group's rats, and your amount over what it is (you owe, you're owed, or the paid
 * total) on the right. One component for the Tabs page and anywhere else a group is shown as a card.
 */
export function GroupCard({ kind, rat, title, dates, people, photoUri, balance, total, closed, right, onPress, onLongPress }: {
  kind: GroupKind;
  /** A couple's picture. */
  rat?: GroupRatId;
  title: string; dates: string; people: string[]; photoUri?: string | null;
  /** Open groups show where the user stands; paid ones (and even ones) show the total instead. */
  balance?: ItemBalance; total: number;
  closed?: boolean;
  /** In place of where you stand: for a group you aren't on yet, which has no balance to show. */
  right?: React.ReactNode;
  /** Unset for a card that leads nowhere. */
  onPress?: () => void; onLongPress?: () => void;
}) {
  const { bg } = groupLook(kind);
  return (
    <ItemCard
      closed={closed}
      badge={<GroupBadge kind={kind} rat={rat} photoUri={photoUri} size={Badge.size} />}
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
