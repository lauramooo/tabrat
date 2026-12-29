import { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { BillTypeIcon } from '@/components/FigmaIcons';
import { GroupArt } from '@/components/GroupArt';
import { groupLook } from '@/utils/groupKinds';
import { DraftChip, ListRow, ListRowFigure } from '@/components/design';
import { C } from '@/constants/colors';
import { Radius } from '@/constants/spacing';
import type { GroupKind, SplitRecord } from '@/types';
import { fmt } from '@/utils/calculator';
import { fmtDate } from '@/utils/date';
import { balanceText, isDraftBill, type ItemBalance } from '@/utils/useMyBalances';

/**
 * A bill or a group as a `ListRow`, the same row as a rat's on the Rats tab (no card, the tile big): a
 * receipt icon (a bill) or the group's photo or colour, its name over "Dec 5 · 4 rats", and where you stand on the
 * right. Home's bills and All tabs.
 */

// As big as a rat's bubble in their list.
const TILE = 52;

/** "4 rats", or "just you". */
export function ratsLabel(n: number) {
  return n <= 1 ? 'just you' : `${n} rats`;
}

/** A bill's tile: the receipt icon, outlined in the darker pink, in a pink tile shaped like a group's. */
/** A row's big square tile on the left: a colour with its icon on it (a bill's, a group's, a part of settings). */
export function RowTile({ bg, children }: { bg: string; children: React.ReactNode }) {
  return <View style={[s.groupTile, { backgroundColor: bg }]}>{children}</View>;
}

export function ReceiptTile() {
  return <RowTile bg={C.tripBg}><BillTypeIcon color={C.tripFg} size={22} /></RowTile>;
}

/** A group's tile: its photo, or its kind's colour with its picture (`GroupArt`). */
export function GroupTile({ kind, photoUri }: { kind: GroupKind; photoUri?: string | null }) {
  const [failed, setFailed] = useState<string | null>(null);
  const showPhoto = !!photoUri && photoUri !== failed;
  return (
    <View style={[s.groupTile, { backgroundColor: groupLook(kind).bg }]}>
      {showPhoto
        ? <Image source={{ uri: photoUri! }} style={StyleSheet.absoluteFill} onError={() => setFailed(photoUri!)} />
        : <GroupArt kind={kind} width={TILE} height={TILE} />}
    </View>
  );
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

/** A standalone bill as a row: its receipt tile, name, date · rats, and where you stand. */
export function BillListRow({ bill, balance, closed, onPress, onLongPress }: {
  bill: SplitRecord; balance?: ItemBalance; closed?: boolean; onPress: () => void; onLongPress?: () => void;
}) {
  const name = bill.restaurantName || 'Receipt';
  return (
    <ListRow lead={<ReceiptTile />} title={name}
      sub={`${bill.receiptDate || fmtDate(bill.date)} · ${ratsLabel(bill.people.length)}`}
      right={<Standing balance={balance} total={bill.total} currency={bill.currency} closed={closed} draft={!closed && isDraftBill(bill)} />}
      onPress={onPress} onLongPress={onLongPress} />
  );
}

/** A group as a row: its photo or colour, name, its kind (Trip, Couple…) · rats, and where you stand. */
export function GroupListRow({ kind, title, photoUri, people, balance, total, closed, onPress, onLongPress }: {
  kind: GroupKind; title: string; photoUri?: string | null; people: string[];
  balance?: ItemBalance; total: number; closed?: boolean; onPress: () => void; onLongPress?: () => void;
}) {
  return (
    <ListRow lead={<GroupTile kind={kind} photoUri={photoUri} />} title={title}
      sub={`${groupLook(kind).label} · ${ratsLabel(people.length)}`}
      right={<Standing balance={balance} total={total} currency={balance?.currency} closed={closed} />}
      onPress={onPress} onLongPress={onLongPress} />
  );
}

const s = StyleSheet.create({
  struck: { color: C.textSub, textDecorationLine: 'line-through' },
  groupTile: { width: TILE, height: TILE, borderRadius: Radius.md, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
});
