import { useEffect, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { BalanceChip, Button, Divider, DivideBadge, ReceiptLines, ReceiptSection, ReceiptSettleBox, ReceiptTotal, ShareCardHeader, ShareImageModal, shareCardStyles, TotalsRow, TotalsTotal } from '@/components/design';
import { receiptLineStyles } from '@/components/design/Statement';
import { SendIcon } from '@/components/FigmaIcons';
import { TabCodeRow, useSendText } from '@/components/ShareCodeModal';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { useSplitStore } from '@/store/useSplitStore';
import type { ExtraCharge, PersonSplit, ReceiptItem } from '@/types';
import { applyGifts, calculateSplits, chargeLabel, chargesTotal, fmt, isEvenSplit, serviceCharge } from '@/utils/calculator';
import { fmtDate } from '@/utils/date';
import { itemDetailLabels } from '@/utils/items';
import { generateJoinCode, joinInviteMessage } from '@/utils/joinCode';
import { sameName, useMyName } from '@/utils/sortPeople';

// A person's split with any gift applied: `total` is what they actually pay, `giftDelta` how far
// that is from their own items (negative when treated, positive when covering someone).
export type BillSplit = PersonSplit & { giftNote?: string; giftDelta?: number };

/** The open bill's split for each person (me first), before gifts and after. */
export function useBillSplits() {
  const { items, people, tax, tip, extraCharges, coveredPeople, coveredBy } = useSplitStore();
  const extraTotal = chargesTotal(extraCharges);
  const total = items.reduce((s, i) => s + i.price, 0) + tax + tip + extraTotal;
  const myName = useMyName();
  const rawSplits = useMemo(
    () => {
      const lo = myName?.toLowerCase();
      const raw = calculateSplits(items, people, tax, tip, extraTotal);
      return [...raw].sort((a, b) => {
        if (lo && a.person.name.toLowerCase() === lo) return -1;
        if (lo && b.person.name.toLowerCase() === lo) return 1;
        return a.person.name.localeCompare(b.person.name);
      });
    },
    [items, people, tax, tip, extraTotal, myName],
  );
  // What everyone actually pays once any gift is applied — the same math the saved bill uses.
  const splits = useMemo(() => {
    const gifted = applyGifts(rawSplits.map((sp) => ({ name: sp.person.name, amount: sp.total })), coveredPeople, coveredBy);
    const treated = coveredPeople.filter((n) => gifted.some((g) => g.name === n));
    return rawSplits.map((sp, i): BillSplit => {
      const total = gifted[i].amount;
      const giftDelta = total - sp.total;
      if (Math.abs(giftDelta) < 0.005) return sp;
      return {
        ...sp,
        total,
        giftDelta,
        giftNote: treated.includes(sp.person.name) ? `Treated by ${coveredBy.join(' & ')}` : `Covering ${treated.join(' & ')}`,
      };
    });
  }, [rawSplits, coveredPeople, coveredBy]);
  return { rawSplits, splits, total };
}

/**
 * The tax, tip and charge lines that close a set of figures — the whole bill's, or one person's
 * share of them, with `chargeRatio` scaling each charge to that share. Every charge is named and
 * given its own line, the way the Items tab lists them: lumping them together as "Charges" left
 * people reading a figure with nothing to tell them what it was for.
 */
function chargeLines(tax: number, tip: number, extraCharges: ExtraCharge[], chargeRatio: number) {
  const service = serviceCharge(extraCharges);
  return [
    ...(tax > 0.005 ? [{ key: 'tax', label: 'Tax', amount: tax }] : []),
    ...(tip > 0.005 ? [{ key: 'tip', label: service ? 'Extra tip' : 'Tip', amount: tip }] : []),
    ...extraCharges
      .filter((c) => !c.skipped)
      .map((c) => ({
        key: c.id,
        label: chargeLabel(c),
        amount: (c.isDiscount ? -c.amount : c.amount) * chargeRatio,
        credit: c.isDiscount,
      }))
      .filter((l) => Math.abs(l.amount) > 0.005),
  ];
}

/** The same block for one person: their share of the tax, the tip and each charge, plus any gift. */
function splitTotals(split: BillSplit, extraCharges: ExtraCharge[]) {
  const extraTotal = chargesTotal(extraCharges);
  // Everyone's share of the charges is the same proportion of each, so their share of one charge
  // is their share of the lot scaled by that charge's part of it.
  const ratio = Math.abs(extraTotal) > 0.005 ? split.extraShare / extraTotal : 0;
  return [
    ...chargeLines(split.taxShare, split.tipShare, extraCharges, ratio),
    ...(split.giftDelta ? [{ key: 'gift', label: split.giftNote ?? 'Gift', amount: split.giftDelta, credit: split.giftDelta < 0 }] : []),
  ];
}

// -- Evenly split ----------------------------------------------------------------

/**
 * The bill as the restaurant printed it: every item at its own price, then tax and the charges,
 * then what the bill came to. Only for a bill split equally — there, each copy of the receipt would
 * otherwise be the same list of divided fractions, which tells nobody what anything cost.
 */
function WholeBillLines({ title }: { title?: string }) {
  const { items, tax, tip, extraCharges } = useSplitStore();
  const total = items.reduce((sum, i) => sum + i.price, 0) + tax + tip + chargesTotal(extraCharges);
  return (
    <>
      {!!title && <ReceiptSection label={title} />}
      <ReceiptLines
        lines={items.map((item) => ({
          key: item.id,
          name: item.name,
          sub: itemDetailLabels(item).join(', ') || undefined,
          amount: item.price,
        }))}
      />
      <Divider style={receiptLineStyles.divider} />
      <View style={st.totals}>
        {chargeLines(tax, tip, extraCharges, 1).map(({ key, ...l }) => <TotalsRow key={key} {...l} />)}
        <TotalsTotal label="Bill total" amount={total} />
      </View>
    </>
  );
}

/** The line that does the dividing, under the bill total: the ÷n badge the item lines use, spelled out. */
function DivideLine({ n }: { n: number }) {
  return (
    <View style={st.divideRow}>
      <DivideBadge n={n} />
      <Text style={st.divideText}>{n} people</Text>
    </View>
  );
}

/**
 * One rat's own receipt for a bill — laid out exactly like their receipt in a trip or home
 * (`PersonReceiptContent`): their bubble over their name, the lines they're on, then the grey box
 * with where that leaves them. The bubble is the rat's own — their photo if they've set one,
 * otherwise their initials — where a whole group's receipt carries the group's picture instead.
 */
export function PersonBillReceipt({ split, index, restaurantName, date, payerName, billTotal, joinCode }: {
  split: BillSplit; index: number; restaurantName?: string; date?: string; payerName?: string;
  /** The whole bill, so the person who paid it is shown as owed the rest of it, not their own share. */
  billTotal: number;
  joinCode?: string;
}) {
  const { items, people, extraCharges } = useSplitStore();
  const name = split.person.name;
  const isPayer = !!payerName && sameName(payerName, name);
  const owes = !!payerName && !isPayer && split.total > 0.005;
  // Tax, charges and a gift are the one run of lines on the receipt that isn't itemised: they are
  // the bill's totals block, set here exactly as it's set on the Items tab.
  const extras = splitTotals(split, extraCharges);
  // Split equally, the receipt is the bill itself with one division at the bottom, not a list of
  // everyone's fractions.
  const even = isEvenSplit(items, people);
  const evenShare = billTotal / Math.max(people.length, 1);

  return (
    <>
      <View style={{ alignItems: 'center', gap: 6 }}>
        <Avatar name={name} index={index} size={44} twoLetter />
        <ShareCardHeader title={name} subtitle={[restaurantName, date].filter(Boolean).join(' · ')} code={joinCode} />
      </View>
      <BalanceChip balance={isPayer ? billTotal - split.total : -split.total} style={{ alignSelf: 'center' }} />

      {even ? (
        <>
          <WholeBillLines />
          <DivideLine n={people.length} />
          {/* Being treated moves the figure off the even share, so both are shown — otherwise the
              total under a ÷4 wouldn't be a quarter of anything. */}
          {!!split.giftDelta && (
            <View style={st.totals}>
              <TotalsRow label="Even share" amount={evenShare} />
              <TotalsRow label={split.giftNote ?? 'Gift'} amount={split.giftDelta} credit={split.giftDelta < 0} />
            </View>
          )}
        </>
      ) : (
        <>
          <ReceiptLines
            lines={[
              ...split.itemShares.map(({ item, share }) => ({
                key: item.id,
                name: item.name,
                sub: itemDetailLabels(item).join(', ') || undefined,
                divide: item.assignedTo.length,
                amount: share,
              })),
              ...(split.itemShares.length === 0 ? [{ key: 'none', name: 'No items', amount: 0, muted: true }] : []),
            ]}
          />

          {extras.length > 0 && (
            <View>
              <Divider style={receiptLineStyles.divider} />
              <View style={st.totals}>
                {extras.map(({ key, ...l }) => <TotalsRow key={key} {...l} />)}
              </View>
            </View>
          )}
        </>
      )}

      <ReceiptTotal amount={split.total} />

      <ReceiptSettleBox lines={[{
        label: owes ? `${name} owes ${payerName}` : isPayer ? `${name} paid the bill` : `${name}'s share`,
        amount: split.total,
      }]} />
    </>
  );
}

function ShareCardContent({ splits, total, restaurantName, date, mode, colorOffset = 0, joinCode }: {
  splits: BillSplit[]; total: number; restaurantName?: string; date?: string; mode: 'short' | 'full'; colorOffset?: number; joinCode?: string;
}) {
  const { items, people, extraCharges } = useSplitStore();
  // Everyone on everything: itemising it under each name prints the same bill four times over, so
  // the full card names what everyone pays and then shows the bill once, divided at the bottom.
  const even = isEvenSplit(items, people);
  return (
    <>
      <ShareCardHeader title={restaurantName} subtitle={date ? fmtDate(date) || date : undefined} code={joinCode} />
      {splits.map((s, i) => (
        <View key={s.person.id}>
          <View style={shareCardStyles.row}>
            <Avatar name={s.person.name} index={colorOffset + i} size={32} twoLetter />
            <Text style={shareCardStyles.personName}>{s.person.name}</Text>
            {(mode === 'short' || even) && <Text style={shareCardStyles.bigAmount}>{fmt(s.total)}</Text>}
          </View>
          {mode === 'full' && !even && s.itemShares.length > 0 && (
            <View style={st.shareItems}>
              {s.itemShares.map(({ item, share }) => (
                <View key={item.id}>
                  <View style={st.lineRow}>
                    <Text style={st.lineName} numberOfLines={1}>{item.name}</Text>
                    <DivideBadge n={item.assignedTo.length} />
                    <Text style={st.lineAmt}>{fmt(share)}</Text>
                  </View>
                  {itemDetailLabels(item).length > 0 && (
                    <Text style={st.lineModifiers} numberOfLines={1}>{itemDetailLabels(item).join(', ')}</Text>
                  )}
                </View>
              ))}
              <Divider style={st.divider} />
              {splitTotals(s, extraCharges).map(({ key, ...l }) => <TotalsRow key={key} {...l} />)}
              <TotalsTotal amount={s.total} />
            </View>
          )}
          {i < splits.length - 1 && <View style={shareCardStyles.sep} />}
        </View>
      ))}
      {mode === 'full' && even ? (
        <>
          <Divider style={[st.divider, { marginTop: 12 }]} />
          <WholeBillLines title="The bill" />
          <DivideLine n={people.length} />
        </>
      ) : splits.length > 1 && (
        <>
          <Divider style={[st.divider, { marginTop: 12 }]} />
          <TotalsTotal label="Bill total" amount={total} />
        </>
      )}
    </>
  );
}

type ShareMode = 'short' | 'full';

/** The whole bill, for a receipt that divides it once rather than itemising it per person. */
type EvenBill = { n: number; items: ReceiptItem[]; tax: number; tip: number; total: number };

// Plain-text version of the share card — the fallback when the image can't be made.
function splitsAsText(splits: BillSplit[], total: number, mode: ShareMode, extraCharges: ExtraCharge[], even: EvenBill | null, restaurantName?: string, date?: string) {
  const header = [restaurantName || 'Bill summary', date ? fmtDate(date) || date : ''].filter(Boolean).join(' — ');
  const names = splits.map((s) => `${s.person.name}: ${fmt(s.total)}`);
  // Split equally, the text reads the way the card does: who pays what, then the bill once.
  if (even && mode === 'full') {
    const items = even.items.map((i) => `  • ${i.name} ${fmt(i.price)}`);
    const charges = chargeLines(even.tax, even.tip, extraCharges, 1).map((l) => `  • ${l.label} ${fmt(l.amount)}`);
    return [
      header, '', ...names, '', 'The bill', ...items, ...charges,
      `Bill total: ${fmt(even.total)}`, `÷ ${even.n} people`,
      ...(splits.length === 1 ? ['', `Total: ${fmt(total)}`] : []),
    ].join('\n');
  }
  const people = splits.map((s, i) => {
    if (mode === 'short' || s.itemShares.length === 0) return names[i];
    const items = s.itemShares.map(({ item, share }) => `  • ${item.name} ${fmt(share)}`);
    const extras = splitTotals(s, extraCharges).map((l) => `  • ${l.label} ${fmt(l.amount)}`);
    return [names[i], ...items, ...extras].join('\n');
  });
  return [header, '', ...people, '', `Total: ${fmt(total)}`].join('\n');
}

/**
 * The one share sheet for a bill, from its ⋮ menu and its Split step: the receipt (short or full) as
 * an image, and the tab code and link. `personId` narrows it to that person's receipt. A bill in a
 * trip or home invites to that trip or home.
 */
export function BillShareModal({ personId, onClose }: { personId?: string; onClose: () => void }) {
  const { restaurantName, receiptDate, savedSplitId, history, trips, homes, activeTripId, activeHomeId, saveSplit, updateRecord, items, people, tax, tip, paidBy, extraCharges } = useSplitStore();
  const all = useBillSplits();
  const at = all.splits.findIndex((s) => s.person.id === personId);
  const splits = at < 0 ? all.splits : [all.splits[at]];
  const total = at < 0 ? all.total : splits[0].total;
  const payerName = paidBy ? people.find((p) => p.id === paidBy)?.name : undefined;

  const record = history.find((r) => r.id === savedSplitId);
  const trip = trips.find((t) => t.id === (record?.tripId ?? activeTripId));
  const home = homes.find((h) => h.id === (record?.homeId ?? activeHomeId));
  const group = trip ?? home;
  const kind = trip ? 'trip' : home ? 'home' : 'bill';
  const code = group ? group.joinCode : record?.joinCode;

  // A bill of its own gets its code the first time it's shared, if saving it didn't give it one.
  useEffect(() => {
    if (!savedSplitId) saveSplit();
    else if (record && !record.tripId && !record.homeId && !record.joinCode) updateRecord(record.id, { joinCode: generateJoinCode() });
  }, [savedSplitId, record, saveSplit, updateRecord]);

  const { send, ways } = useSendText();
  // One rat's own receipt has a single shape — the one their receipt takes in a trip or home —
  // so there's nothing to toggle between.
  const onePerson = at >= 0;
  const modes: ShareMode[] = onePerson ? ['full'] : ['short', 'full'];
  const date = receiptDate || undefined;
  const name = restaurantName || undefined;
  const even: EvenBill | null = isEvenSplit(items, people) ? { n: people.length, items, tax, tip, total: all.total } : null;

  return (
    <ShareImageModal
      title={onePerson ? 'Share receipt' : 'Share bill'}
      fileName={onePerson ? `${splits[0].person.name}-receipt.png` : 'bill-summary.png'}
      onClose={onClose}
      variants={modes.map((m) => ({
        key: m,
        label: m === 'short' ? 'Short' : 'Full',
        content: onePerson
          ? <PersonBillReceipt split={splits[0]} index={at} restaurantName={name} date={date ? fmtDate(date) || date : undefined} payerName={payerName} billTotal={all.total} joinCode={code} />
          : <ShareCardContent splits={splits} total={total} restaurantName={name} date={date} mode={m} colorOffset={Math.max(at, 0)} joinCode={code} />,
        text: splitsAsText(splits, total, m, extraCharges, even, name, date),
      }))}
      extra={!!code && <TabCodeRow code={code} />}
      actions={!!code && (ways ?? (
        <Button variant="secondary" size="small" label="Share link" icon={<SendIcon color={C.text} size={13} />}
          onPress={() => send(joinInviteMessage(kind, code, group?.name))} />
      ))}
    />
  );
}

const st = StyleSheet.create({
  divider: { backgroundColor: C.border, marginVertical: 8 },
  // Sits under the bill total, in the figures' own column, since that's the number it divides.
  divideRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 6, marginTop: 4 },
  divideText: { color: C.textSub, ...Type.cardDesc },
  lineAmt: { color: C.text, ...Type.pillLabel },
  lineModifiers: { color: C.textDim, ...Type.caption, marginLeft: 8, marginTop: -2, marginBottom: 2 },
  lineName: { flex: 1, color: C.text, ...Type.cardDesc },
  lineRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 2 },
  shareItems: { gap: 2, marginTop: 4 },
  // The run of tax/charge lines sits in off the rule a little, the way the items above it do.
  totals: { paddingTop: 4 },
});
