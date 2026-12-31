import { StyleSheet } from 'react-native';
import { BillTypeIcon } from '@/components/FigmaIcons';
import { GroupBadge } from '@/components/GroupArt';
import { groupLook } from '@/utils/groupKinds';
import { DraftChip, ListRow, ListRowFigure, ROW_BADGE, RowBadge } from '@/components/design';
import { C } from '@/constants/colors';
import type { GroupKind, GroupRatId, SplitRecord } from '@/types';
import { fmt } from '@/utils/calculator';
import { fmtDate } from '@/utils/date';
import { balanceText, isDraftBill, type ItemBalance } from '@/utils/useMyBalances';

/**
 * A bill or a group as a `ListRow`, the same row as a rat's on the Rats tab (no card, the circle big): a
 * receipt icon (a bill) or the group's photo or colour, its name over "Dec 5 · 4 rats", and where you stand on the
 * right. Home's bills and All tabs.
 */

/** "4 rats", or "just you". */
export function ratsLabel(n: number) {
  return n <= 1 ? 'just you' : `${n} rats`;
}

/** A tab's round badge: the receipt icon, outlined in the darker pink, on pink. */
export function ReceiptBadge() {
  return <RowBadge Icon={BillTypeIcon} bg={C.tripBg} fg={C.tripFg} />;
}

/** Where you stand, on a row's right: your amount (pink-red you owe, green you're owed) over what it is. */
function Standing({ balance, total, currency, closed, draft }: {
  balance?: ItemBalance; total: number; currency?: string; closed?: boolean; draft?: boolean;
}) {
  if (draft) return <DraftChip />;
  if (closed || !balance) return <ListRowFigure amount={fmt(total, currency)} caption="Settled" amountStyle={s.struck} />;
  const { label, amount } = balanceText(balance);
  return (
    <ListRowFigure caption={label} amount={amount != null ? fmt(amount, balance.currency) : undefined}
      amountStyle={{ color: balance.owe > 0.005 ? C.errorText : C.successText }} />
  );
}

/** A standalone bill as a row: its receipt badge, name, date · rats, and where you stand. */
export function BillListRow({ bill, balance, closed, onPress, onLongPress }: {
  bill: SplitRecord; balance?: ItemBalance; closed?: boolean; onPress: () => void; onLongPress?: () => void;
}) {
  const name = bill.restaurantName || 'Receipt';
  return (
    <ListRow lead={<ReceiptBadge />} title={name}
      sub={`${bill.receiptDate || fmtDate(bill.date)} · ${ratsLabel(bill.people.length)}`}
      right={<Standing balance={balance} total={bill.total} currency={bill.currency} closed={closed} draft={!closed && isDraftBill(bill)} />}
      onPress={onPress} onLongPress={onLongPress} />
  );
}

/** A group as a row: its photo or colour, name, its kind (Trip, Couple…) · rats, and where you stand. */
export function GroupListRow({ kind, rat, title, photoUri, people, balance, total, closed, onPress, onLongPress }: {
  kind: GroupKind; rat?: GroupRatId; title: string; photoUri?: string | null; people: string[];
  balance?: ItemBalance; total: number; closed?: boolean; onPress: () => void; onLongPress?: () => void;
}) {
  return (
    <ListRow lead={<GroupBadge kind={kind} rat={rat} photoUri={photoUri} size={ROW_BADGE} />} title={title}
      sub={`${groupLook(kind).label} · ${ratsLabel(people.length)}`}
      right={<Standing balance={balance} total={total} currency={balance?.currency} closed={closed} />}
      onPress={onPress} onLongPress={onLongPress} />
  );
}

const s = StyleSheet.create({
  struck: { color: C.textSub, textDecorationLine: 'line-through' },
});
