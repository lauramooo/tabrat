import { Fragment, useEffect, useMemo } from 'react';
import * as Clipboard from 'expo-clipboard';
import { Animated, Image, Modal, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '@/components/Avatar';
import { AvatarStrip } from '@/components/AvatarStrip';
import { Button, DottedChip, useShowCopied, useShowToast, type PayTarget, ModalBackdrop, ModalHeaderRow, modalTitleStyle, sheetCardStyle, useSheetRise, Divider, DivideBadge, LeaderDots, ReceiptLines, ReceiptSection, ReceiptTotal, ShareCardHeader, ShareImageModal, shareCardStyles, TotalsRow, TotalsTotal } from '@/components/design';
import { receiptLineStyles } from '@/components/design/Statement';
import { BellIcon, CopyIcon, PayAppLogoIcon, SendIcon } from '@/components/FigmaIcons';
import { CHEESE, CHEESE_RATIO } from '@/components/AppTitle';
import { Stamp } from '@/components/design/Stamp';
import { usePersonLinks } from '@/components/PersonLinks';
import { QR_CARD_WIDTH, QrCard, TabCodeRow, useSendText } from '@/components/ShareCodeModal';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Radius, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { requestPayInfo } from '@/lib/reminders';
import { useSplitStore } from '@/store/useSplitStore';
import type { ExtraCharge, Person, PersonSplit, ReceiptItem } from '@/types';
import { effectivePayers } from '@/utils/billPayments';
import { applyGifts,calculateSplits, chargeLabel, chargesTotal, fmt, isEvenSplit, rateOf, serviceCharge, sharedCharges } from '@/utils/calculator';
import { fmtDate, fmtMonthDay } from '@/utils/date';
import { errorMessage } from '@/utils/errors';
import { itemDetailLabels } from '@/utils/items';
import { generateJoinCode, joinInviteMessage, joinLink } from '@/utils/joinCode';
import { mediumHaptic } from '@/utils/haptics';
import { shareText } from '@/utils/share';
import { openPayApp, prettyHandle, useMyPayMethod, usePayMethods } from '@/utils/payMethods';
import { sameName, useMyName } from '@/utils/sortPeople';

// A person's split with any gift applied: `total` is what they actually pay, `giftDelta` how far
// that is from their own items (negative when treated, positive when covering someone).
export type BillSplit = PersonSplit & { giftNote?: string; giftDelta?: number };

/** The open bill's split for each person (me first), before gifts and after. */
/**
 * A rat's colour on this bill: their place in the order they were added — the order Assign colours them in. The splits
 * are sorted (you first, then A to Z), so their own positions would colour the same rat differently from one tab to the next.
 */
export function useRatColor() {
  const people = useSplitStore((s) => s.people);
  return (id: string) => Math.max(people.findIndex((p) => p.id === id), 0);
}

export function useBillSplits() {
  const { items, people, tax, tip, extraCharges, coveredPeople, coveredBy } = useSplitStore();
  const extraTotal = chargesTotal(extraCharges);
  const total = items.reduce((s, i) => s + i.price, 0) + tax + tip + extraTotal;
  const myName = useMyName();
  const rawSplits = useMemo(
    () => {
      const lo = myName?.toLowerCase();
      const raw = calculateSplits(items, people, tax, tip, extraCharges);
      return [...raw].sort((a, b) => {
        if (lo && a.person.name.toLowerCase() === lo) return -1;
        if (lo && b.person.name.toLowerCase() === lo) return 1;
        return a.person.name.localeCompare(b.person.name);
      });
    },
    [items, people, tax, tip, extraCharges, myName],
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
/** A label with the rate it works out at, as "Tip (20%)" — worked out on the whole bill, so every copy of the receipt reads the same rate. */
const withRate = (label: string, amount: number, base: number) => {
  const rate = rateOf(Math.abs(amount), base);
  return rate ? `${label} (${rate})` : label;
};

/** What each rate is read against: the items' total, and (for the tip) what's left of it after discounts, as on the Items tab. */
function rateBases(items: ReceiptItem[], extraCharges: ExtraCharge[]) {
  const subtotal = items.reduce((sum, i) => sum + i.price, 0);
  const discounts = extraCharges.reduce((sum, c) => (c.isDiscount && !c.skipped ? sum + c.amount : sum), 0);
  // Was it read off a receipt? As on the Items tab: a photo, a printed subtotal, or a charge that says so.
  const { subtotal: printed, imageUri, imageUrl, tax, tip: tipTotal } = useSplitStore.getState();
  const scanned = printed > 0 || !!imageUri || !!imageUrl || extraCharges.some((c) => c.onBill);
  const tipBase = Math.max(0, subtotal - discounts);
  // The tax and tip rates are the whole bill's, so a person's copy (which carries only their share of each) quotes the rate the group chose.
  return { subtotal, tip: tipBase, items, scanned, taxRate: rateOf(tax, subtotal), tipRate: rateOf(tipTotal, tipBase) };
}
type RateBases = ReturnType<typeof rateBases>;

function chargeLines(tax: number, tip: number, extraCharges: ExtraCharge[], chargeRatio: number, bases: RateBases) {
  const service = serviceCharge(extraCharges);
  return [
    ...(tax > 0.005 ? [{ key: 'tax', label: bases.taxRate ? `Tax (${bases.taxRate})` : 'Tax', amount: tax }] : []),
    ...(tip > 0.005 ? [{ key: 'tip', label: `${service ? 'Extra tip' : 'Tip'}${bases.tipRate ? ` (${bases.tipRate})` : ''}`, amount: tip }] : []),
    ...extraCharges
      .filter((c) => !c.skipped)
      .map((c) => ({
        key: c.id,
        label: withRate(chargeLabel(c), c.amount, c.itemId ? bases.items.find((i) => i.id === c.itemId)?.price ?? bases.subtotal : bases.subtotal),
        amount: (c.isDiscount ? -c.amount : c.amount) * chargeRatio,
        credit: c.isDiscount,
        // The same word the charge wears on the Items tab: where it came from, or the item it's on.
        chip: c.itemId ? { text: bases.items.find((i) => i.id === c.itemId)?.name ?? '' } : undefined,
      }))
      .filter((l) => Math.abs(l.amount) > 0.005),
  ];
}

/** The same block for one person: their share of the tax, the tip and each charge, plus any gift. */
function splitTotals(split: BillSplit, extraCharges: ExtraCharge[], bases: RateBases) {
  // The charges everyone shares in proportion; a discount that went to one item or some people is
  // listed as the amount it came to for this person instead.
  const shared = sharedCharges(extraCharges);
  const extraTotal = chargesTotal(shared);
  // Everyone's share of the charges is the same proportion of each, so their share of one charge
  // is their share of the lot scaled by that charge's part of it.
  const ratio = Math.abs(extraTotal) > 0.005 ? split.extraShare / extraTotal : 0;
  return [
    ...chargeLines(split.taxShare, split.tipShare, shared, ratio, bases),
    ...(split.adjustments ?? []).map((a) => {
      // A voucher shared out by what each rat ordered takes the same percentage off everyone's own items.
      const byOrder = extraCharges.find((c) => c.id === a.id)?.splitBy === 'proportional';
      return { key: `adj-${a.id}`, label: byOrder ? withRate(a.label, a.amount, split.subtotal) : a.label, amount: a.amount, credit: true };
    }),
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
      {!!title && <ReceiptSection mono label={title} />}
      <ReceiptLines mono
        lines={items.map((item) => ({
          key: item.id,
          name: item.name,
          sub: itemDetailLabels(item).join(', ') || undefined,
          amount: item.price,
        }))}
      />
      <View style={st.totals}>
        {chargeLines(tax, tip, extraCharges, 1, rateBases(items, extraCharges)).map(({ key, ...l }) => <TotalsRow mono key={key} {...l} />)}
        <Divider style={[receiptLineStyles.divider, { marginTop: 8 }]} />
        <TotalsTotal mono label="Total" amount={total} />
      </View>
    </>
  );
}

/**
 * How many people an even bill divides among. Someone treated isn't one of them when the rest are
 * the ones covering them: the bill divides among just those, and a total is a plain share of it.
 */
function evenDivisor(people: Person[], covered: string[], coveredBy: string[]) {
  const treated = people.filter((p) => covered.some((n) => sameName(n, p.name)));
  const payers = people.filter((p) => !treated.includes(p));
  const byRest = treated.length > 0 && payers.length > 0 && payers.every((p) => coveredBy.some((n) => sameName(n, p.name)));
  return { n: byRest ? payers.length : people.length, byRest };
}

/** The line that does the dividing, under the bill total: the ÷n badge the item lines use, spelled out. */
function DivideLine({ n }: { n: number }) {
  return (
    <View style={st.divideRow}>
      <DivideBadge n={n} />
      <Text style={st.divideText}>{n} PEOPLE</Text>
    </View>
  );
}

/**
 * A rat's lines on a bill — the items they're on, then their share of the tax and charges. One
 * component for the rat's own receipt and for each rat on the all-rats receipt, so the two are set
 * the same: same type, same spacing.
 */
function ItemisedShare({ split }: { split: BillSplit }) {
  const { items, extraCharges } = useSplitStore();
  const extras = splitTotals(split, extraCharges, rateBases(items, extraCharges));
  return (
    <>
      <ReceiptLines mono
        lines={[
          ...split.itemShares.map(({ item, share }) => ({
            key: item.id,
            name: item.name,
            sub: itemDetailLabels(item).join(', ') || undefined,
            divide: item.assignedTo.length,
            amount: share,
          })),
          ...(split.itemShares.length === 0 ? [{ key: 'none', name: 'No items', muted: true }] : []),
        ]}
      />
      {extras.length > 0 && (
        <View style={st.totals}>
          {extras.map(({ key, ...l }) => <TotalsRow mono key={key} {...l} />)}
        </View>
      )}
    </>
  );
}

/**
 * One rat's own receipt for a bill — laid out exactly like their receipt in a trip or home
 * (`PersonReceiptContent`): their bubble over their name, the lines they're on, then the grey box
 * with where that leaves them. The bubble is the rat's own — their photo if they've set one,
 * otherwise their initials — where a whole group's receipt carries the group's picture instead.
 */
function usePersonBill({ split, index, restaurantName, date, payers = [], billTotal, joinCode, afterHeader, owedFromRats, settled, owedNow, paidOn, bubbles, settledAmount, paidSoFar = 0 }: {
  split: BillSplit; index: number; restaurantName?: string; date?: string;
  /** Who covered the bill and how much each put in (one entry when one rat paid it all). */
  payers?: { name: string; amount: number }[];
  /** The whole bill, so the person who paid it is shown as owed the rest of it, not their own share. */
  billTotal: number;
  joinCode?: string;
  /** Sits under the date, such as the summary's who-paid chip. */
  afterHeader?: React.ReactNode;
  /** How many rats still owe the payer, for the owed card to say "X is owed from 2 rats" as Home's balance card does. */
  owedFromRats?: number;
  /** This rat has been marked settled: the card says so. */
  settled?: boolean;
  /** What the payer is still owed once the settled rats are taken off, in place of what they put in beyond their share. */
  owedNow?: number;
  /** When they settled (ISO), for the settled card's "binks paid laura Nov 3". */
  paidOn?: string;
  /** The payer's card shows the rats who still owe as overlapped bubbles, in place of buttons. */
  bubbles?: { names: string[]; colorOrder: string[] };
  /** On the payer's settled card: all they were paid. */
  settledAmount?: number;
  /** What this rat has already handed over on the bill, so what's left to pay is measured from the bill as it is now. */
  paidSoFar?: number;
}) {
  const { items, people, extraCharges } = useSplitStore();
  const { coveredPeople, coveredBy, friends } = useSplitStore();
  const links = usePersonLinks();
  const myName = useMyName();
  const name = split.person.name;
  const paidIn = payers.find((p) => sameName(p.name, name))?.amount ?? 0;
  const isPayer = paidIn > 0;
  const paidSum = payers.reduce((sum, p) => sum + p.amount, 0);
  // What they've handed over already counts towards what they owe.
  const net = Math.round((paidIn - split.total + paidSoFar) * 100) / 100;
  const owesNow = Math.max(Math.round((split.total - paidIn - paidSoFar) * 100) / 100, 0);
  // Whoever didn't pay owes each payer their part of the share, in proportion to what that payer put in;
  // a payer is owed what they put in beyond their own share, or owes the other payers what falls short.
  const settleLines = !payers.length || paidSum <= 0
    ? [{ label: `${name}'s share`, amount: owesNow }]
    : !isPayer
      ? payers.map((p) => ({ label: `${name} owes ${p.name}`, amount: (owesNow * p.amount) / paidSum }))
      : net < -0.005
        ? [{ label: `${name} owes ${payers.filter((p) => !sameName(p.name, name)).map((p) => p.name).join(' & ') || 'the payer'}`, amount: -net }]
        : [{ label: owedFromRats ? `${name} is owed from ${owedFromRats} ${owedFromRats === 1 ? 'rat' : 'rats'}` : `${name} is owed`, amount: Math.max(net, 0) }];
  // Once settled the card says so: a rat who's settled owes nothing, and a payer whose rats have all settled is owed nothing.
  const payerNames = payers.filter((p) => !sameName(p.name, name)).map((p) => p.name).join(' & ');
  const allSettled = payers.length > 0 && paidSum > 0 && (isPayer ? owedNow !== undefined && owedNow < 0.005 && net >= -0.005 : !!settled);
  if (payers.length > 0 && paidSum > 0 && isPayer && owedNow !== undefined && net >= -0.005 && owedNow >= 0.005) settleLines[0] = { ...settleLines[0], amount: owedNow };
  // Someone being treated owes nothing: their card is purple and says who treated them.
  const treated = coveredPeople.some((n) => sameName(n, name));
  // Nothing on their name and nothing to settle: one card that says so, however many rats covered the bill.
  const nothing = !treated && !allSettled && settleLines.every((l) => l.amount < 0.005);
  const cardLines = treated
    ? [{ display: 'Treated', amount: 0, label: `${coveredBy.join(' & ')} treated ${name}` }]
    : nothing
    ? [{ display: fmt(0), amount: 0, label: `${name} owes nothing` }]
    : allSettled
    ? [{ display: 'Settled', amount: 0, label: [isPayer ? `Everyone paid ${name}` : `${name} paid ${payerNames}`, fmt(isPayer ? settledAmount ?? 0 : paidSoFar || split.total), paidOn ? fmtMonthDay(paidOn) : ''].filter(Boolean).join(' ') }]
    : !isPayer && settleLines.length > 1
    // Owing several people is one card with one total, like Home's: the stub under it lists where each part goes.
    ? [{ label: `${name} owes ${payers.map((p) => p.name).join(' + ')}`, amount: settleLines.reduce((sum, l) => sum + l.amount, 0) }]
    : settleLines;
  // Whom the card sends the money to: each payer who isn't them, with their way of being paid if they've set one
  // (a rat who put in less than their share owes the other payers too).
  const others = payers.filter((p) => !sameName(p.name, name));
  const othersSum = others.reduce((sum, p) => sum + p.amount, 0);
  const owedTo = (p: { amount: number }) => (isPayer ? (othersSum > 0 ? (Math.max(-net, 0) * p.amount) / othersSum : 0) : paidSum > 0 ? (owesNow * p.amount) / paidSum : 0);
  // The first match that is linked to an account: a bill's own copy of the rat can be unlinked while the friend is linked.
  const idOf = (n: string) => [...people, ...friends].find((p) => p.userId && sameName(p.name, n))?.userId ?? links?.[n];
  const payeeIsMe = (n: string) => !!myName && sameName(n, myName);
  const theirMethods = usePayMethods(others.map((p) => (payeeIsMe(p.name) ? undefined : idOf(p.name))));
  const myMethod = useMyPayMethod(others.some((p) => payeeIsMe(p.name)));
  const payTargets: PayTarget[] = others.map((p, i) => ({
    name: p.name, amount: owedTo(p), method: payeeIsMe(p.name) ? myMethod : theirMethods[i],
    index: Math.max(people.findIndex((x) => sameName(x.name, p.name)), 0),
    userId: payeeIsMe(p.name) ? undefined : idOf(p.name),
    guest: !payeeIsMe(p.name) && !idOf(p.name),
  }));
  const owesTone = payers.length > 0 && paidSum > 0 ? !isPayer || net < -0.005 : true;
  // Tax, charges and a gift are the one run of lines on the receipt that isn't itemised: they are
  // the bill's totals block, set here exactly as it's set on the Items tab.
  // Split equally, the receipt is the bill itself with one division at the bottom, not a list of
  // everyone's fractions.
  const even = isEvenSplit(items, people, extraCharges);
  const { n: divideBy, byRest: coveredByRest } = evenDivisor(people, coveredPeople, coveredBy);
  const evenShare = billTotal / Math.max(divideBy, 1);

  const stamp: 'owe' | 'owed' | 'settled' | 'treated' | 'nothing' = treated ? 'treated' : nothing ? 'nothing' : allSettled ? 'settled' : owesTone ? 'owe' : 'owed';
  // What they've handed over, counting a settle with nothing logged as the whole share.
  const paidAmt = isPayer ? 0 : allSettled ? paidSoFar || split.total : paidSoFar;
  const stillOwes = cardLines.reduce((sum, l) => sum + l.amount, 0);
  return {
    split, name, index, afterHeader, restaurantName, date, joinCode, items, even, divideBy, coveredByRest, evenShare,
    stamp, paidAmt, paidOn, payerNames, payTargets, stillOwes, owesTone, allSettled, treated, nothing, isPayer, coveredBy, billTotal,
    bubbles: !treated && !allSettled && !nothing && isPayer ? bubbles : undefined,
  };
}

type PersonBillProps = Parameters<typeof usePersonBill>[0];

/** A payee's logo: their app's, or a dashed "?" when they haven't said how they like to be paid. */
function PayLogo({ x }: { x: PayTarget }) {
  return x.method
    ? <View style={st.payeeLogo}><PayAppLogoIcon app={x.method.app} size={18} /></View>
    : <View style={[st.payeeLogo, st.payeeLogoUnknown]}><Text style={st.payeeUnknown}>?</Text></View>;
}

const payeeTag = (x: PayTarget) => (x.method ? `${x.method.name} ${prettyHandle(x.method.handle)}` : `Reach out to ${x.name} for payment details`);

/** A receipt heading with the state's colour marked behind it, like a highlighter: pink for what's owed, green for is owed, purple for treated. */
function Marked({ children, bg }: { children: string; bg?: string }) {
  return (
    <View style={st.markedRow}>
      <Text style={[st.markedText, bg ? { backgroundColor: bg } : null]}>{children}</Text>
    </View>
  );
}

/** What a rat owes: per person to pay, a pink "Pay lei to Sam" line, and under it their app's logo, app and handle, with how much at the right. All set as receipt text, no card. */
function PayRows({ targets, label, amount }: { targets: PayTarget[]; label: string; amount: number }) {
  // Owing, but with nobody known to send it to: just the figure.
  return (
    <View style={st.payRows}>
      <Divider style={receiptLineStyles.divider} />
      {targets.length ? targets.map((x) => (
        <View key={x.name} style={st.payBlock}>
          <Marked bg={C.oweSoft}>{`Pay ${fmt(x.amount)} to ${x.name}`}</Marked>
          <View style={st.payRow}>
            {!!x.method && <PayLogo x={x} />}
            <Text style={[st.payRowTag, { flex: 1 }]} numberOfLines={2}>{payeeTag(x)}</Text>
          </View>
        </View>
      )) : (
        <View style={st.payBlock}>
          <Marked bg={C.oweSoft}>{`${label} ${fmt(amount)}`}</Marked>
        </View>
      )}
    </View>
  );
}

const CARD_TONES = {
  owed: C.successSoft,
  treated: C.purpleSoft,
  settled: C.blueSoft,
} as const;

/** The owes block's shape for every other state — owed (pale green), treated (pale purple), settled or nothing (pale blue): a marked title, then small print at the left and the figure at the right. */
function StatusBox({ tone, title, tag, bubbles }: { tone: keyof typeof CARD_TONES; title: string; tag?: string; amount?: string; bubbles?: { names: string[]; colorOrder: string[] } }) {
  const bg = CARD_TONES[tone];
  return (
    <View style={st.payRows}>
      <Divider style={receiptLineStyles.divider} />
      <View style={st.payBlock}>
        <Marked bg={bg}>{title}</Marked>
        <View style={st.payRow}>
          {!!bubbles?.names.length && <AvatarStrip names={bubbles.names} colorOrder={bubbles.colorOrder} size={28} align="left" max={3} ringColor={C.white} />}
          <Text style={[st.payRowTag, { flex: 1 }]} numberOfLines={2}>{tag ?? ''}</Text>
        </View>
      </View>
    </View>
  );
}

/**
 * One rat's own receipt for a bill — their bubble with the stamp for where they stand at the right of it,
 * their name, the bill and its date, the lines they're on, their total, then under it what's been paid,
 * what's still owed as a card with whom to send it to (or "paid in full"), closed by "split with tab rat".
 */
export function PersonBillReceipt(props: PersonBillProps) {
  const r = usePersonBill(props);
  const { split } = r;
  return (
    <>
      <View style={st.personHead}>
        <Avatar name={r.name} index={r.index} size={52} twoLetter />
        <View style={st.personStamp}><Stamp side={r.stamp} size={STAMP_HEAD} /></View>
      </View>
      <ShareCardHeader mono spaced title={r.name} subtitle={r.restaurantName} date={r.date} code={r.joinCode} />
      {r.afterHeader}

      {r.even ? (
        <>
          <WholeBillLines />
          <DivideLine n={r.divideBy} />
          {/* Being treated moves the figure off the even share, so both are shown — otherwise the
              total under a ÷4 wouldn't be a quarter of anything. */}
          {!!split.giftDelta && !r.coveredByRest && (
            <View style={st.totals}>
              <TotalsRow mono label="Even share" amount={r.evenShare} />
              <TotalsRow mono label={split.giftNote ?? 'Gift'} amount={split.giftDelta} credit={split.giftDelta < 0} />
            </View>
          )}
        </>
      ) : (
        <ItemisedShare split={split} />
      )}

      <ReceiptTotal mono amount={split.total} />

      {/* What's been paid comes off the total, line by line. */}
      {r.paidAmt > 0.005 && (
        <Text style={st.paidLine}>{['Paid', fmt(r.paidAmt), r.paidOn ? fmtMonthDay(r.paidOn) : ''].filter(Boolean).join(' · ').replace(/^Paid · /, 'Paid ')}</Text>
      )}
      {r.allSettled && !r.treated ? (
        <StatusBox tone="settled" title="Paid in full"
          tag={['Last payment', r.paidOn ? fmtMonthDay(r.paidOn) : '', r.payerNames ? `to ${r.payerNames}` : ''].filter(Boolean).join(' · ')} />
      ) : r.treated ? (
        <StatusBox tone="treated" title={`${r.name} treated`} tag={`by ${r.coveredBy.join(' & ')}`} />
      ) : r.nothing ? (
        <StatusBox tone="settled" title="Owes nothing" />
      ) : r.owesTone ? (
        <PayRows targets={r.payTargets} label={r.paidAmt > 0.005 ? 'Still owes' : 'Owes'} amount={r.stillOwes} />
      ) : (
        <StatusBox tone="owed" title={`${r.name} is owed ${fmt(r.stillOwes)}`} tag={r.bubbles?.names.length ? `from ${r.bubbles.names.join(' + ')}` : undefined} bubbles={r.bubbles} />
      )}
      <SplitWithTabRat />
    </>
  );
}

/**
 * Under a rat's receipt, for what they owe: dotted chips to copy each payer's handle (tag, number or
 * email), open their app, and — first, in black — ask anyone who hasn't said how they like to be paid.
 */
export function PersonBillPayChips(props: PersonBillProps) {
  const r = usePersonBill(props);
  const showCopied = useShowCopied();
  const showToast = useShowToast();
  const myName = useMyName();
  const { savedSplitId, restaurantName } = useSplitStore();
  if (r.stamp !== 'owe' || !r.owesTone || r.payTargets.length === 0) return null;
  const copy = async (handle: string) => { mediumHaptic(); await Clipboard.setStringAsync(handle); showCopied(); };
  const request = async (x: PayTarget) => {
    // On Tab Rat: a notification in the app. Not: a text to send, which can't point them at the app.
    if (x.userId && savedSplitId && myName) {
      try {
        await requestPayInfo({ userId: x.userId, name: x.name, amount: x.amount, itemId: savedSplitId, itemName: restaurantName || 'Receipt' }, myName);
        showToast({ message: `Asked ${x.name} how to pay`, Icon: BellIcon });
      } catch (e) {
        showToast({ message: errorMessage(e, 'Could not send the request'), Icon: BellIcon });
      }
      return;
    }
    void shareText(`Hey ${x.name}, how would you like to be paid? I owe you ${fmt(x.amount)}.`);
  };
  // Those still to be asked first, in black.
  const groups = [...r.payTargets.filter((x) => !x.method), ...r.payTargets.filter((x) => x.method)];
  return (
    <View style={st.chips}>
      {groups.map((x) => x.method ? (
        <Fragment key={x.name}>
          <DottedChip icon={<CopyIcon color={C.text} size={13} />} label={`Copy ${x.name}’s ${x.method.name}`} onPress={() => { void copy(x.method!.handle); }} />
          {/* Zelle lives inside a bank's app: there's no app of its own to open. */}
          {x.method.app !== 'zelle' && <DottedChip label={`Open ${x.method.name}`} onPress={() => { void openPayApp(x.method!, x.amount); }} />}
        </Fragment>
      ) : (x.userId || x.guest) ? (
        <DottedChip key={x.name} black icon={<SendIcon color={C.white} size={13} />} label={`Reach out to ${x.name} for payment details`} onPress={() => { void request(x); }} />
      ) : null)}
    </View>
  );
}

/** Who covered the bill and how much each put in, as the summary page reads them: a lone payer put in the whole bill, whatever amount is stored. */
function useBillPayers(billTotal: number) {
  const { people, paidBy } = useSplitStore();
  const payersState = useSplitStore((s) => s.payers);
  return effectivePayers(payersState, paidBy, billTotal)
    .flatMap((p) => { const n = people.find((x) => x.id === p.personId)?.name; return n ? [{ name: n, amount: p.amount }] : []; });
}

/** The all-rats receipt's closing pay info: who covered the bill and how they like to be paid, set as the rat's own receipt sets where to send it. */
function BillPayInfo({ total }: { total: number }) {
  const { people, friends } = useSplitStore();
  const links = usePersonLinks();
  const myName = useMyName();
  const payers = useBillPayers(total);
  const idOf = (n: string) => [...people, ...friends].find((p) => p.userId && sameName(p.name, n))?.userId ?? links?.[n];
  const isMe = (n: string) => !!myName && sameName(n, myName);
  const theirMethods = usePayMethods(payers.map((p) => (isMe(p.name) ? undefined : idOf(p.name))));
  const myMethod = useMyPayMethod(payers.some((p) => isMe(p.name)));
  if (payers.length === 0) return null;
  return (
    <View style={st.payRows}>
      <Divider style={receiptLineStyles.divider} />
      {payers.map((p, i) => {
        const method = isMe(p.name) ? myMethod : theirMethods[i];
        return (
          <View key={p.name} style={st.payBlock}>
            <Marked bg={C.successSoft}>{`${p.name} paid ${fmt(p.amount)}`}</Marked>
            <View style={st.payRow}>
              {!!method && <PayLogo x={{ name: p.name, amount: p.amount, method, index: 0 }} />}
              <Text style={[st.payRowTag, { flex: 1 }]} numberOfLines={2}>
                {method ? `${method.name} ${prettyHandle(method.handle)}` : 'No payment details yet'}
              </Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

/** The receipt's last line: "Split with Tabrat" and the cheese. */
function SplitWithTabRat() {
  return (
    <View style={st.splitWith}>
      <Text style={st.splitWithText}>Split with Tab Rat</Text>
      <Image source={CHEESE} resizeMode="contain" style={st.splitWithCheese} accessibilityIgnoresInvertColors />
    </View>
  );
}

/** A rat with nothing on their name: no items, and nothing covered for anyone either. */
const noItems = (s: BillSplit) => s.itemShares.length === 0 && Math.abs(s.total) < 0.005;

export function ShareCardContent({ splits, total, restaurantName, date, mode, joinCode, afterHeader }: {
  splits: BillSplit[]; total: number; restaurantName?: string; date?: string; mode: 'short' | 'full'; joinCode?: string; afterHeader?: React.ReactNode;
}) {
  const { items, people, extraCharges } = useSplitStore();
  const colorOf = useRatColor();
  // Everyone on everything: itemising it under each name prints the same bill four times over, so
  // the full card names what everyone pays and then shows the bill once, divided at the bottom.
  const even = isEvenSplit(items, people, extraCharges);
  const { coveredPeople, coveredBy } = useSplitStore();
  return (
    <>
      <ShareCardHeader mono title={restaurantName} subtitle={date ? fmtDate(date) || date : undefined} code={joinCode} />
      {afterHeader}
      {splits.map((s, i) => (
        <View key={s.person.id} style={{ marginTop: i === 0 ? 16 : mode === 'full' && !even ? 10 : 4 }}>
          {/* Between one rat's section and the next on the full receipt: a solid rule, heavier than the
              hairlines inside a section, so where one rat ends and the next begins is plain. */}
          {i > 0 && mode === 'full' && !even && <View style={st.ratRule} />}
          <View style={shareCardStyles.row}>
            <Avatar name={s.person.name} index={colorOf(s.person.id)} size={32} twoLetter />
            <Text style={[st.monoName, st.personName, !(mode === 'short' || even || noItems(s)) && { flex: 1 }]} numberOfLines={1}>{s.person.name}</Text>
            {noItems(s) ? (
              // Said in words, not as a line that dots its way to $0.00.
              <Text style={[st.monoName, { flex: 1, textAlign: 'right', color: C.textSub }]} numberOfLines={1}>No items</Text>
            ) : (mode === 'short' || even || s.itemShares.length === 0) && (
              <>
                <LeaderDots />
                <Text style={st.monoName}>{fmt(s.total)}</Text>
              </>
            )}
          </View>
          {mode === 'full' && !even && s.itemShares.length > 0 && (
            // The receipt's card spaces its children 10 apart (ShareImageModal's `shareCard`), which is what
            // puts the air around a rat's own breakdown and total; inside a rat's block here it has to be asked for.
            <View style={{ gap: 10 }}>
              <ItemisedShare split={s} />
              <TotalsTotal mono amount={s.total} />
            </View>
          )}
        </View>
      ))}
      {mode === 'full' && even ? (
        <>
          <Divider style={[st.divider, { marginTop: 12 }]} />
          <WholeBillLines title="The bill" />
          <DivideLine n={evenDivisor(people, coveredPeople, coveredBy).n} />
        </>
      ) : splits.length > 1 && (
        <>
          {mode === 'full'
            ? <View style={[st.ratRule, { marginTop: 10, marginBottom: 0 }]} />
            : <Divider style={[receiptLineStyles.divider, { marginTop: 12 }]} />}
          <TotalsTotal mono label={mode === 'full' ? 'Bill total' : 'Total'} amount={total} />
        </>
      )}
      <BillPayInfo total={total} />
      <SplitWithTabRat />
    </>
  );
}

type ShareMode = 'short' | 'full';

/** The whole bill, for a receipt that divides it once rather than itemising it per person. */
type EvenBill = { n: number; items: ReceiptItem[]; tax: number; tip: number; total: number };

// Plain-text version of the share card — the fallback when the image can't be made.
function splitsAsText(splits: BillSplit[], total: number, mode: ShareMode, extraCharges: ExtraCharge[], even: EvenBill | null, restaurantName?: string, date?: string) {
  const header = [restaurantName || 'Bill summary', date ? fmtDate(date) || date : ''].filter(Boolean).join(' — ');
  const names = splits.map((s) => `${s.person.name}: ${noItems(s) ? 'no items' : fmt(s.total)}`);
  const bases = rateBases(useSplitStore.getState().items, extraCharges);
  // Split equally, the text reads the way the card does: who pays what, then the bill once.
  if (even && mode === 'full') {
    const items = even.items.map((i) => `  • ${i.name} ${fmt(i.price)}`);
    const charges = chargeLines(even.tax, even.tip, extraCharges, 1, bases).map((l) => `  • ${l.label} ${fmt(l.amount)}`);
    return [
      header, '', ...names, '', 'The bill', ...items, ...charges,
      `Bill total: ${fmt(even.total)}`, `÷ ${even.n} people`,
      ...(splits.length === 1 ? ['', `Total: ${fmt(total)}`] : []),
    ].join('\n');
  }
  const people = splits.map((s, i) => {
    if (mode === 'short' || s.itemShares.length === 0) return names[i];
    const items = s.itemShares.map(({ item, share }) => `  • ${item.name} ${fmt(share)}`);
    const extras = splitTotals(s, extraCharges, bases).map((l) => `  • ${l.label} ${fmt(l.amount)}`);
    return [names[i], ...items, ...extras].join('\n');
  });
  return [header, '', ...people, '', `Total: ${fmt(total)}`].join('\n');
}

/**
 * The one share sheet for a bill, from its ⋮ menu and its Split step: the receipt (short or full) as
 * an image, and the tab code and link. `personId` narrows it to that person's receipt. A bill in a
 * trip or home invites to that trip or home.
 */
/** The open bill's invite code and what it invites to: its trip or home's, or its own (given the first time it's shared). */
function useBillCode(generate = false) {
  const { savedSplitId, history, trips, homes, activeTripId, activeHomeId, saveSplit, updateRecord } = useSplitStore();
  const record = history.find((r) => r.id === savedSplitId);
  const trip = trips.find((t) => t.id === (record?.tripId ?? activeTripId));
  const home = homes.find((h) => h.id === (record?.homeId ?? activeHomeId));
  const group = trip ?? home;
  const kind = trip ? 'trip' : home ? 'home' : 'bill';
  const code = group ? group.joinCode : record?.joinCode;

  // A bill of its own gets its code only when someone opens its invite (`generate`): until then it has none,
  // and nothing that merely shows a receipt makes one.
  useEffect(() => {
    if (!savedSplitId) saveSplit();
    else if (generate && record && !record.tripId && !record.homeId && !record.joinCode) updateRecord(record.id, { joinCode: generateJoinCode() });
  }, [savedSplitId, record, saveSplit, updateRecord, generate]);
  return { code, kind: kind as 'bill' | 'trip' | 'home', groupName: group?.name };
}

export function BillShareModal({ personId, initialKey, onClose }: { personId?: string; initialKey?: ShareMode; onClose: () => void }) {
  const { restaurantName, receiptDate, items, people, tax, tip, extraCharges, coveredPeople, coveredBy } = useSplitStore();
  const all = useBillSplits();
  const colorOf = useRatColor();
  const at = all.splits.findIndex((s) => s.person.id === personId);
  const splits = at < 0 ? all.splits : [all.splits[at]];
  const total = at < 0 ? all.total : splits[0].total;
  const payers = useBillPayers(all.total);
  const { code, kind, groupName } = useBillCode();
  const group = groupName ? { name: groupName } : undefined;

  const { send, ways } = useSendText();
  // One rat's own receipt has a single shape — the one their receipt takes in a trip or home —
  // so there's nothing to toggle between.
  const onePerson = at >= 0;
  const modes: ShareMode[] = onePerson ? ['full'] : ['short', 'full'];
  const date = receiptDate || undefined;
  const name = restaurantName || undefined;
  const even: EvenBill | null = isEvenSplit(items, people, extraCharges) ? { n: evenDivisor(people, coveredPeople, coveredBy).n, items, tax, tip, total: all.total } : null;

  return (
    <ShareImageModal
      initialKey={initialKey}
      title={onePerson ? 'Share receipt' : 'Share bill'}
      fileName={onePerson ? `${splits[0].person.name}-receipt.png` : 'bill-summary.png'}
      onClose={onClose}
      variants={modes.map((m) => ({
        key: m,
        label: m === 'short' ? 'Short' : 'Full',
        content: onePerson
          ? <PersonBillReceipt split={splits[0]} index={colorOf(splits[0].person.id)} restaurantName={name} date={date ? fmtDate(date) || date : undefined} payers={payers} billTotal={all.total} joinCode={code} />
          : <ShareCardContent splits={splits} total={total} restaurantName={name} date={date} mode={m} joinCode={code} />,
        text: splitsAsText(splits, total, m, extraCharges, even, name, date),
      }))}
      extra={!!code && <TabCodeRow code={code} />}
      actions={!!code && (ways ?? (
        <Button variant="secondary" filled size="small" label="Share link" icon={<SendIcon color={C.text} size={13} />}
          onPress={() => send(joinInviteMessage(kind, code, group?.name ?? (name || undefined)))} />
      ))}
    />
  );
}

/**
 * The invite sheet, set like a group's Add expense sheet: rises from the bottom with the tab's QR
 * code, code and link side by side.
 */
export function BillInviteSheet({ onClose }: { onClose: () => void }) {
  const { code, kind, groupName } = useBillCode(true);
  const restaurantName = useSplitStore((s) => s.restaurantName);
  const { send, ways } = useSendText();
  const { enter, close } = useSheetRise();
  const insets = useSafeAreaInsets();
  const win = useWindowDimensions();
  const rise = enter.interpolate({ inputRange: [0, 1], outputRange: [win.height, 0] });
  const dismiss = () => close(onClose);

  return (
    <Modal visible transparent animationType="none" onRequestClose={dismiss}>
      <ModalBackdrop style={st.sheetBackdrop} onPress={() => {}}>
        <Pressable style={StyleSheet.absoluteFill} onPress={dismiss}>
          <Animated.View style={[StyleSheet.absoluteFill, st.dim, { opacity: enter }]} />
        </Pressable>
        <Animated.View style={{ width: '100%', transform: [{ translateY: rise }] }} pointerEvents="box-none">
          <View style={[sheetCardStyle, { paddingBottom: insets.bottom + Spacing.xl, maxHeight: win.height - insets.top - Spacing.md }]}>
            <ModalHeaderRow title={<Text style={modalTitleStyle} numberOfLines={1}>{`Invite to ${groupName ?? (restaurantName || 'tab')}`}</Text>} onClose={dismiss} />
            {!!code && (
              <View style={st.others}>
                {/* The code to scan, up front; the code to type and the link to send sit under it. */}
                <View style={st.qrGroup}>
                  <QrCard value={joinLink(code)} outlined />
                </View>
                <View style={st.codeWidth}><TabCodeRow code={code} large /></View>
                <View style={st.shareRow}>
                  {ways ?? <Button variant="primary" size="small" label="Share" icon={<SendIcon color={C.text} size={13} />} onPress={() => send(joinInviteMessage(kind, code, groupName ?? (restaurantName || undefined)))} />}
                </View>
              </View>
            )}
          </View>
        </Animated.View>
      </ModalBackdrop>
    </Modal>
  );
}

const STAMP_HEAD = 76;
// The receipt's closing text is DM Mono capitals; the cheese at the end of "split with tab rat" is the text's own height.
const END_FONT = 11;
const st = StyleSheet.create({
  // The bubble centred, the stamp at the receipt's right: pressed a little over the corner, as if by hand.
  personHead: { alignItems: 'center', justifyContent: 'center', height: 60, marginBottom: 8 },
  personStamp: { position: 'absolute', right: -4, top: -8 },
  // Darker than the card's own fill, whatever its colour.
  // 10 under the receipt above it.
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  payRows: { gap: 14, marginTop: 12 },
  payBlock: { gap: 8 },
  markedRow: { flexDirection: 'row' },
  markedText: { fontFamily: 'DMMono_500Medium', fontSize: 15, color: C.text, textTransform: 'uppercase' },
  payRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  payRowName: { fontFamily: 'DMMono_500Medium', fontSize: 15, color: C.text, textTransform: 'uppercase' },
  payRowTag: { fontFamily: 'DMMono_400Regular', fontSize: 12, color: C.textSub, textTransform: 'uppercase' },
  payRowAmount: { fontFamily: 'DMMono_500Medium', fontSize: 20, color: C.text },
  payeeLogo: { width: 32, height: 32, borderRadius: 16, borderWidth: 1, borderColor: C.border, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center' },
  payeeLogoUnknown: { borderStyle: 'dashed', borderColor: C.textSub },
  paidLine: { fontFamily: 'DMMono_400Regular', fontSize: 12, color: C.textSub, textTransform: 'uppercase', paddingTop: 8 },
  payeeUnknown: { ...Type.caption, color: C.textSub },
  splitWith: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, marginTop: 20 },
  splitWithText: { fontFamily: 'DMMono_400Regular', fontSize: END_FONT, lineHeight: END_FONT + 4, color: C.textSub, textTransform: 'uppercase' },
  splitWithCheese: { height: END_FONT + 2, width: (END_FONT + 2) * CHEESE_RATIO },
  sheetBackdrop: { flex: 1, justifyContent: 'flex-end' },
  dim: { backgroundColor: 'rgba(0,0,0,0.45)' },
  others: { gap: Spacing.md, paddingTop: Spacing.md },
  ways: { flexDirection: 'row', gap: Spacing.sm },
  way: { flex: 1, alignItems: 'center' },
  qrGroup: { alignItems: 'center', gap: Spacing.sm },
  // The code field is as wide as the QR card it sits under.
  codeWidth: { width: QR_CARD_WIDTH, alignSelf: 'center' },
  shareRow: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.sm },
  divider: { backgroundColor: C.border, marginVertical: 8 },
  monoName: { ...Type.cardDesc, color: '#1a1a1a', fontFamily: 'DMMono_400Regular', textTransform: 'uppercase' },
  personName: { flexShrink: 1 },
  ratRule: { borderTopWidth: 2, borderColor: C.textDim, marginBottom: 20 },
  // Sits under the bill total, in the figures' own column, since that's the number it divides.
  divideRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 6, marginTop: 4 },
  divideText: { color: C.textSub, ...Type.cardDesc, fontFamily: 'DMMono_400Regular' },
  // The run of tax/charge lines sits in off the rule a little, the way the items above it do.
  totals: { paddingTop: 16 },
});
