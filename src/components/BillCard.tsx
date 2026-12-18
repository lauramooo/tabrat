import { AvatarStrip } from '@/components/AvatarStrip';
import { BillTypeIcon } from '@/components/FigmaIcons';
import { DraftChip, IconBadge, ItemBalanceCell, ItemCard } from '@/components/design';
import { C } from '@/constants/colors';
import { fmtDate } from '@/utils/date';
import { isDraftBill, type ItemBalance } from '@/utils/useMyBalances';
import type { SplitRecord } from '@/types';

/**
 * A standalone bill as a list row: date over the name over its rats, and where the user stands on
 * the right. One component for Home and the Tabs page, so the two can't drift apart.
 */
export function BillCard({ bill, balance, closed, onPress, onLongPress }: {
  bill: SplitRecord; balance?: ItemBalance; closed?: boolean;
  onPress: () => void; onLongPress?: () => void;
}) {
  const draft = !closed && isDraftBill(bill);
  return (
    <ItemCard
      closed={closed}
      badge={<IconBadge bg={C.billBg}><BillTypeIcon color={C.billFg} size={16} /></IconBadge>}
      meta={bill.receiptDate || fmtDate(bill.date)}
      title={bill.restaurantName || 'Receipt'}
      sub={<AvatarStrip names={bill.people} size={22} align="left" ringColor={C.card} />}
      right={draft ? <DraftChip /> : <ItemBalanceCell balance={balance} total={bill.total} closed={closed} currency={bill.currency} />}
      pressBorderColor={C.billBg}
      onPress={onPress}
      onLongPress={onLongPress}
    />
  );
}
