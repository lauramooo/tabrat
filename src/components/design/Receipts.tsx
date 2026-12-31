import { Fragment, useState, type ComponentProps } from 'react';
import { useNickname } from '@/utils/nicknames';
import { Image, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { CHEESE, CHEESE_RATIO } from '@/components/AppTitle';
import { AvatarStrip } from '@/components/AvatarStrip';
import { BellIcon, CopyIcon, InfoIcon, PayAppLogoIcon } from '@/components/FigmaIcons';
import { GroupBadge } from '@/components/GroupArt';
import { usePersonLinks } from '@/components/PersonLinks';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { requestPayInfo } from '@/lib/reminders';
import { useSplitStore } from '@/store/useSplitStore';
import { fmt, type LedgerLine, type PersonReceipt, type Settlement } from '@/utils/calculator';
import { fmtDateShort, fmtMonthDay } from '@/utils/date';
import { errorMessage } from '@/utils/errors';
import { lightHaptic } from '@/utils/haptics';
import { openPayApp, prettyHandle, useMyPayMethod, usePayMethods, type PayMethod } from '@/utils/payMethods';
import { shareText } from '@/utils/share';
import { HouseholdAvatar } from '@/components/HouseholdAvatar';
import { fromNames, owesText, toNames, togetherName } from '@/utils/households';
import { andList, sameName, useMyName } from '@/utils/sortPeople';
import type { GroupKind, GroupRatId, SettlePayment } from '@/types';
import { AskHowToPayButton } from './AskHowToPayButton';
import { useShowToast } from './CopiedToast';
import { useCopy } from './CopiedTag';
import { Divider } from './Divider';
import { DottedChip } from './DottedChip';
import { ShareCardHeader, shareCardStyles } from './ShareImageModal';
import { LeaderDots, receiptLineStyles, Statement, statementText } from './Statement';
import { Stamp, type StampSide } from './Stamp';
import { Text } from './Text';
import { TotalsTotal } from './Totals';

// The white receipts on a trip or home's Rats tab: everyone together, or one person's own.

// -- Per-person receipt ----------------------------------------------------------

export function ReceiptSection({ label, mono }: { label: string; mono?: boolean }) {
  return <Text style={[s.rSection, mono && s.mono]}>{label}</Text>;
}

export { LeaderDots };

export type ReceiptLineData = { key?: string; name: string; sub?: string; /** Left off, the line is only words ("No items"): no dots, no figure. */ amount?: number; muted?: boolean; divide?: number; /** How many of it: a ×n pill before the ÷n one. */ qty?: number };

/**
 * The pill beside a receipt line's amount saying how many: ×n for how many of it (in the pink of the Items
 * tab's ×n chip), ÷n for how many people share it (the same pill in grey). Nothing under 2.
 */
export function CountBadge({ n, op }: { n: number; op: '×' | '÷' }) {
  if (n < 2) return null;
  const divide = op === '÷';
  return (
    <View style={[s.rCountBadge, divide ? s.rDivideBadge : s.rQtyBadge]}>
      <Text style={[s.rCountText, divide ? s.rDivideText : s.rQtyText]}>{op}{n}</Text>
    </View>
  );
}

/**
 * A receipt's closing total, ruled off from the lines above it — set like the total under a bill's
 * own charges on the Items tab, since they are the same figure read in two places.
 */
export function ReceiptTotal({ label = 'Total', amount, currency, mono, tight }: { label?: string; amount: number; currency?: string; mono?: boolean; /** Under a list of lines: the same distance below the rule as a line has under the one above it. */ tight?: boolean }) {
  return (
    <>
      <Divider style={receiptLineStyles.divider} />
      <TotalsTotal label={label} amount={amount} currency={currency} mono={mono} style={tight ? { marginTop: 8 } : undefined} />
    </>
  );
}

/**
 * One printed line of a receipt — set exactly like a line of a trip or home statement
 * (`receiptLineStyles`): the name and its amount on one row, any detail in small grey type under.
 */
export function ReceiptLine({ name, sub, amount, currency, muted, divide, qty, mono }: ReceiptLineData & { currency?: string; mono?: boolean }) {
  const dim = muted && { color: C.textSub };
  const font = mono && s.mono;
  return (
    <View style={[receiptLineStyles.line, mono && s.monoLine]}>
      <View style={receiptLineStyles.row}>
        <Text style={[receiptLineStyles.name, mono ? { flexShrink: 1 } : { flex: 1 }, font, dim]}>{name}</Text>
        {!!qty && <CountBadge op="×" n={qty} />}
        {!!divide && <CountBadge op="÷" n={divide} />}
        {/* The dots are laid out far wider than the space and cut off by the box around them: a Text that is
            itself too narrow ends in an ellipsis however it's told to clip. */}
        {mono && amount !== undefined && <LeaderDots />}
        {/* A line that takes money off (a discount, or being treated) reads as a minus, not as a
            currency symbol in front of a negative number. */}
        {amount !== undefined && (
          <Text style={[receiptLineStyles.amount, font, dim]}>
            {amount < -0.005 ? `−${fmt(-amount, currency)}` : fmt(amount, currency)}
          </Text>
        )}
      </View>
      {!!sub && <Text style={[receiptLineStyles.sub, font]}>{sub}</Text>}
    </View>
  );
}

/** A run of receipt lines, ruled off from one another the way a statement's lines are. */
export function ReceiptLines({ lines, currency, mono }: { lines: ReceiptLineData[]; currency?: string; mono?: boolean }) {
  return (
    <View>
      {lines.map((l, i) => (
        <View key={l.key ?? `${l.name}-${i}`}>
          {i > 0 && !mono && <Divider style={receiptLineStyles.divider} />}
          <ReceiptLine name={l.name} sub={l.sub} divide={l.divide} qty={l.qty} amount={l.amount} muted={l.muted} currency={currency} mono={mono} />
        </View>
      ))}
    </View>
  );
}

/** Someone a receipt sends money to: how much, and the way they like to be paid (none yet if they haven't said). */
export type PayTarget = { name: string; /** A household's name ("Mia & Tom"), when that's who's paid; `name` is then the one to send it to. */ label?: string; amount: number; method: PayMethod | null; /** Their colour order among the rats. */ index: number; /** No account: asking them how to pay can't point them at the app. */ guest?: boolean; /** Their account, when they have one: asking how to pay goes to them in the app. */ userId?: string };

/**
 * Who each amount goes to, with the way they like to be paid: your own from this device, anyone
 * else's from their account (matched through the screen's person links, then `extraPeople` and your
 * rat list).
 */
export function usePayTargets(entries: { name: string; amount: number; /** Everyone in it, when it's a household: paid through whichever of them has said how. */ all?: string[] }[], indexOf: (name: string) => number, extraPeople: { name: string; userId?: string }[] = []): PayTarget[] {
  const friends = useSplitStore((st) => st.friends);
  const links = usePersonLinks();
  const myName = useMyName();
  const isMe = (n: string) => !!myName && sameName(n, myName);
  // The first match that is linked to an account: a bill's own copy of the rat can be unlinked while the friend is linked.
  const idOf = (n: string) => [...extraPeople, ...friends].find((p) => p.userId && sameName(p.name, n))?.userId ?? links?.[n];
  const namesOf = (e: { name: string; all?: string[] }) => e.all ?? [e.name];
  const everyone = entries.flatMap(namesOf);
  const theirMethods = usePayMethods(everyone.map((n) => (isMe(n) ? undefined : idOf(n))));
  const myMethod = useMyPayMethod(everyone.some(isMe));
  const methodOf = (n: string) => (isMe(n) ? myMethod : theirMethods[everyone.indexOf(n)] ?? null);
  return entries.map((e) => {
    // A household: whoever has said how they're paid, else whoever can be asked in the app.
    const names = namesOf(e);
    const name = names.find((n) => !!methodOf(n)) ?? names.find((n) => !isMe(n) && !!idOf(n)) ?? e.name;
    return {
      name, amount: e.amount, method: methodOf(name),
      ...(names.length > 1 && { label: togetherName(names) }),
      index: Math.max(indexOf(name), 0),
      userId: isMe(name) ? undefined : idOf(name),
      guest: !isMe(name) && !idOf(name),
    };
  });
}

/** A receipt's head: the rat's bubble centred, the stamp for where they stand pressed over the right corner as if by hand. */
export function ReceiptPersonHead({ name, index, stamp, household }: { name: string; index: number; stamp: StampSide; /** Everyone it's for, when it's a household's, and each one's colour. */ household?: { names: string[]; indexOf: (name: string) => number } }) {
  return (
    <View style={s.personHead}>
      {household ? <HouseholdAvatar {...household} size={52} /> : <Avatar name={name} index={index} size={52} twoLetter />}
      <View style={s.personStamp}><Stamp side={stamp} size={STAMP_HEAD} /></View>
    </View>
  );
}

/** A payee's logo: their app's, or a dashed "?" when they haven't said how they like to be paid. */
export function PayLogo({ x }: { x: Pick<PayTarget, 'method'> }) {
  return x.method
    ? <View style={s.payeeLogo}><PayAppLogoIcon app={x.method.app} size={18} /></View>
    : <View style={[s.payeeLogo, s.payeeLogoUnknown]}><Text style={s.payeeUnknown}>?</Text></View>;
}

const payeeTag = (x: PayTarget) => (x.method ? `${x.label ? `${x.name}’s ` : ''}${x.method.name} ${prettyHandle(x.method.handle)}` : `Reach out to ${x.name} for payment details`);

/** A receipt heading with the state's colour marked behind it, like a highlighter: pink for what's owed, green for is owed, purple for treated, blue for settled. */
export function Marked({ children, bg }: { children: string; bg?: string }) {
  return (
    <View style={s.markedRow}>
      <Text style={[s.markedText, bg ? { backgroundColor: bg } : null]}>{children}</Text>
    </View>
  );
}

/**
 * What's owed, closing a receipt: per person to pay, a pink "Pay $12 to Sam" line, and under it their
 * app's logo, app and handle. All set as receipt text, no card. `titleOf` words a line differently
 * (the everyone receipt's "lei owes sam $12").
 */
export function PayRows({ targets, label, amount, currency, titleOf, tagOf = payeeTag, bg = C.oweSoft }: {
  targets: PayTarget[]; label: string; amount: number; currency?: string;
  titleOf?: (x: PayTarget, i: number) => string;
  /** The small print under each title; by default their app and handle. */
  tagOf?: (x: PayTarget) => string;
  /** The highlight; pink for what's owed. */
  bg?: string;
}) {
  // Owing, but with nobody known to send it to: just the figure.
  return (
    <View style={s.payRows}>
      <Divider style={receiptLineStyles.divider} />
      {targets.length ? targets.map((x, i) => (
        <View key={`${x.name}-${i}`} style={s.payBlock}>
          <Marked bg={bg}>{titleOf ? titleOf(x, i) : `Pay ${fmt(x.amount, currency)} to ${x.label ?? x.name}`}</Marked>
          <View style={s.payRow}>
            {!!x.method && <PayLogo x={x} />}
            <Text style={[s.payRowTag, { flex: 1 }]} numberOfLines={2}>{tagOf(x)}</Text>
          </View>
        </View>
      )) : (
        <View style={s.payBlock}>
          <Marked bg={bg}>{`${label} ${fmt(amount, currency)}`}</Marked>
        </View>
      )}
    </View>
  );
}

// Why a group's receipt can say to pay someone who never paid for your share: what the "Why …?" chip opens.
const POOLED_NOTE =
  'A group’s spending goes into one shared pot. Instead of paying back each tab to whoever covered it, '
  + 'Tab Rat works out the fewest payments that square everyone up, so the rat you pay isn’t always the one '
  + 'who paid for you. It all evens out: nobody pays more than they owe, and everyone gets back what they’re owed.';

/**
 * Under a receipt, for what's owed: dotted chips to copy each payee's handle (tag, number or email),
 * open their app, and — first — ask anyone who hasn't said how they like to be paid. On a trip or home's
 * receipt a "Why …?" chip leads, opening a line on why the rat to pay may not be who you'd expect (the
 * group's payments are pooled and simplified); a bill's receipt always pays back whoever paid it, so it has none. One
 * set for a bill's receipt and a trip or home's. `about` is what the asking is for: on Tab Rat it's a
 * notification in the app; without it (or for a guest), a text to send.
 */
type PayAbout = { kind: 'bill' | 'trip' | 'home'; id: string; name: string };

/** Asking a payee how they like to be paid: on Tab Rat a notification in the app; without it (or for a guest), a text to send. */
export function useAskHowToPay(currency?: string, about?: PayAbout) {
  const showToast = useShowToast();
  const myName = useMyName();
  return async (x: PayTarget) => {
    if (x.userId && about && myName) {
      try {
        await requestPayInfo({ userId: x.userId, name: x.name, amount: x.amount, itemId: about.id, itemName: about.name, kind: about.kind, currency }, myName);
        showToast({ message: `Asked ${x.name} how to pay`, Icon: BellIcon });
      } catch (e) {
        showToast({ message: errorMessage(e, 'Could not send the request'), Icon: BellIcon });
      }
      return;
    }
    void shareText(`Hey ${x.name}, how would you like to be paid? I owe you ${fmt(x.amount, currency)}.`);
  };
}

/** `noAsk`: leave out the ask chip, when the screen has its own Ask how to pay button (Home's Settle up sheet). */
export function PayChips({ targets, currency, about, noAsk }: {
  targets: PayTarget[]; currency?: string;
  about?: PayAbout; noAsk?: boolean;
}) {
  const request = useAskHowToPay(currency, about);
  const [why, setWhy] = useState(false);
  if (targets.length === 0) return null;
  const pooled = about?.kind === 'trip' || about?.kind === 'home';
  // Those still to be asked come first.
  const ordered = [...targets.filter((x) => !x.method), ...targets.filter((x) => x.method)];
  return (
    <View>
    <View style={s.payChips}>
      {pooled && (
        <DottedChip icon={<InfoIcon color={C.text} size={13} />} label={targets.length === 1 ? `Why ${targets[0].label ?? targets[0].name}?` : 'Why them?'}
          onPress={() => { lightHaptic(); setWhy((w) => !w); }} />
      )}
      {ordered.map((x) => x.method ? (
        <Fragment key={x.name}>
          <CopyChip label={`Copy ${x.name}’s ${x.method.name}`} text={x.method.handle} />
          {/* Zelle lives inside a bank's app: there's no app of its own to open. */}
          {x.method.app !== 'zelle' && <DottedChip label={`Open ${x.method.name}`} onPress={() => { void openPayApp(x.method!, x.amount); }} />}
        </Fragment>
      ) : (x.userId || x.guest) && !noAsk ? (
        <AskHowToPayButton key={x.name} who={targets.length === 1 ? undefined : x.name} onPress={() => { void request(x); }} />
      ) : null)}
    </View>
    {why && <Text style={s.pooledNote}>{POOLED_NOTE}</Text>}
    </View>
  );
}

/** A pay chip that copies a handle, with Copied! inside it for a moment after. */
function CopyChip({ label, text }: { label: string; text: string }) {
  const { copied, copy } = useCopy();
  return <DottedChip icon={<CopyIcon color={C.text} size={13} />} label={label} copied={copied} onPress={() => { void copy(text); }} />;
}

const CARD_TONES = {
  owed: C.successSoft,
  treated: C.purpleSoft,
  settled: C.blueSoft,
} as const;

/** The owes block's shape for every other state — owed (pale green), treated (pale purple), settled or nothing (pale blue): a marked title, then small print under it. */
export function StatusBox({ tone, title, tag, bubbles }: { tone: keyof typeof CARD_TONES; title: string; tag?: string; bubbles?: { names: string[]; colorOrder: string[] } }) {
  return (
    <View style={s.payRows}>
      <Divider style={receiptLineStyles.divider} />
      <View style={s.payBlock}>
        <Marked bg={CARD_TONES[tone]}>{title}</Marked>
        {(!!tag || !!bubbles?.names.length) && (
          <View style={s.payRow}>
            {!!bubbles?.names.length && <AvatarStrip names={bubbles.names} colorOrder={bubbles.colorOrder} size={28} align="left" max={3} ringColor={C.white} />}
            <Text style={[s.payRowTag, { flex: 1 }]} numberOfLines={2}>{tag ?? ''}</Text>
          </View>
        )}
      </View>
    </View>
  );
}

/** The receipt's last line: "Split with Tab Rat" and the cheese. */
export function SplitWithTabRat() {
  return (
    <View style={s.splitWith}>
      <Text style={s.splitWithText}>Split with Tab Rat</Text>
      <Image source={CHEESE} resizeMode="contain" style={s.splitWithCheese} accessibilityIgnoresInvertColors />
    </View>
  );
}

/** The heavier rule between one rat's block and the next on an all-rats receipt. */
export function RatRule({ style }: { style?: StyleProp<ViewStyle> }) {
  return <View style={[s.ratRule, style]} />;
}

function lineSub(date: string | undefined, rest: string) {
  const d = date ? fmtDateShort(date) : '';
  return [d, rest].filter(Boolean).join(' · ');
}

// What they still owe overall (negative = they get money back), from the payments still to make.
const owedBalance = (r: PersonReceipt) => r.toSend.reduce((sum, t) => sum + t.amount, 0) - r.toReceive.reduce((sum, t) => sum + t.amount, 0);
const sumOf = (xs: { amount: number }[]) => xs.reduce((sum, x) => sum + x.amount, 0);

/** Where a rat stands, for the stamp and the block closing their receipt. */
function personStanding(r: PersonReceipt, ledger: LedgerLine[]): StampSide {
  if (r.toSend.length) return 'owe';
  if (r.toReceive.length) return 'owed';
  return ledger.length ? 'settled' : 'nothing';
}

/**
 * One rat's receipt in a trip or home — set exactly like their receipt for a bill
 * (`PersonBillReceipt`): their bubble with the stamp, their name over the group's and its dates, the
 * statement's lines (each with its date, who paid, and the balance after it), the balance ruled off
 * under them, then what's owed and where to send it, closed by "split with tab rat".
 */
export function PersonReceiptContent({ person, index, people, receipt: r, ledger, currency, title, subtitle, ...lineProps }: {
  person: string; index: number;
  /** Everyone in the group, in avatar-color order. */
  people: string[];
  receipt: PersonReceipt; ledger: LedgerLine[]; currency?: string; title: string; subtitle?: string;
} & Pick<ComponentProps<typeof Statement>, 'onPressLine' | 'canPressLine' | 'below'>) {
  const nick = useNickname();
  const stamp = personStanding(r, ledger);
  const payTargets = usePayTargets(r.toSend.map((t) => ({ name: t.to, amount: t.amount, all: t.toAll })), (n) => people.indexOf(n));
  const lastPayment = [...ledger].reverse().find((l) => l.payment && !l.pending);
  const owedBy = r.toReceive.flatMap(fromNames);
  const names = r.members ?? [person];
  return (
    <>
      <ReceiptPersonHead name={person} index={index} stamp={stamp} household={r.members && { names: r.members, indexOf: (n) => people.indexOf(n) }} />
      <ShareCardHeader mono spaced title={togetherName(names, nick)} subtitle={title} date={subtitle} />

      <Statement ledger={ledger} currency={currency} {...lineProps} />

      <ReceiptTotal mono tight label="Balance" amount={owedBalance(r)} currency={currency} />

      {stamp === 'owe' ? (
        <PayRows targets={payTargets} label="Owes" amount={sumOf(r.toSend)} currency={currency} />
      ) : stamp === 'owed' ? (
        <StatusBox tone="owed" title={`${togetherName(names)} ${names.length > 1 ? 'are' : 'is'} owed ${fmt(sumOf(r.toReceive), currency)}`}
          tag={`from ${r.toReceive.map((t) => togetherName(fromNames(t))).join(' + ')}`} bubbles={{ names: owedBy, colorOrder: people }} />
      ) : stamp === 'settled' ? (
        <StatusBox tone="settled" title="All settled"
          tag={lastPayment ? ['Last payment', fmtMonthDay(lastPayment.date), lastPayment.paidTo ? `${lastPayment.paidBy[0]} to ${lastPayment.paidTo}` : ''].filter(Boolean).join(' · ') : undefined} />
      ) : (
        <StatusBox tone="settled" title="Owes nothing" />
      )}
      <SplitWithTabRat />
    </>
  );
}

export function personReceiptText(person: string, r: PersonReceipt, ledger: LedgerLine[], currency: string | undefined, title: string, subtitle?: string) {
  const who = togetherName(r.members ?? [person]);
  const lines = [`${who} — ${[title, subtitle].filter(Boolean).join(' · ')}`, '', statementText(ledger, owedBalance(r), currency), ''];
  for (const t of r.toSend) lines.push(`Pay ${fmt(t.amount, currency)} to ${togetherName(toNames(t))}`);
  if (r.toReceive.length) lines.push(`${who} ${r.members ? 'are' : 'is'} owed ${fmt(sumOf(r.toReceive), currency)} from ${r.toReceive.map((t) => togetherName(fromNames(t))).join(' + ')}`);
  return lines.join('\n');
}

// -- Everyone summary --------------------------------------------------------------

/** What a rat's line on the all-rats receipt says under their name: what they paid, and where that leaves them. */
const standingNote = (r: PersonReceipt, currency?: string) => [
  `Paid ${fmt(r.paidTotal, currency)}`,
  r.balance < -0.005 ? `${r.members ? 'Owe' : 'Owes'} ${fmt(-r.balance, currency)}` : r.balance > 0.005 ? `${r.members ? 'Are' : 'Is'} owed ${fmt(r.balance, currency)}` : 'Settled',
].join(' · ');

/** The rats summary, set like a bill's all-rats receipt: the group's picture over its name, a line
 *  per rat with their share (and what they paid and where they stand under it), the group total, then
 *  every debt still open with where to send it. */
export function EveryoneReceiptContent({ kind, rat, photoUri, people, receipts, settlements, currency, title, subtitle }: {
  /** What the group is: its colour and picture when it has no photo. */
  kind: GroupKind;
  /** A couple's picture. */
  rat?: GroupRatId;
  /** The group's cover photo. */
  photoUri?: string | null;
  people: string[];
  receipts: Record<string, PersonReceipt>;
  settlements: Settlement[];
  currency?: string;
  title: string;
  subtitle?: string;
}) {
  const shown = people.filter((p) => receipts[p]);
  const paidSoFar = shown
    .map((name) => ({ name: togetherName(receipts[name].members ?? [name]), amount: receipts[name].sent.reduce((sum, x) => sum + x.amount, 0) }))
    .filter((p) => p.amount > 0.005);
  const groupTotal = shown.reduce((sum, p) => sum + receipts[p].shareTotal, 0);
  // Each payee once, with all they're owed: how to pay them is told one time, under what everyone sends them.
  const payees = [...new Set(settlements.map((t) => t.to))];
  const payTargets = usePayTargets(payees.map((name) => ({ name, all: settlements.find((t) => t.to === name)?.toAll, amount: settlements.filter((t) => t.to === name).reduce((sum, t) => sum + t.amount, 0) })), (n) => people.indexOf(n));
  return (
    <>
      <View style={s.personHead}>
        <GroupBadge kind={kind} rat={rat} photoUri={photoUri} size={52} />
      </View>
      <ShareCardHeader mono spaced title={title} date={subtitle} />

      <View>
        {shown.map((p, i) => (
          <View key={p} style={{ marginTop: i === 0 ? 8 : 4 }}>
            <View style={shareCardStyles.row}>
              <HouseholdAvatar names={receipts[p].members ?? [p]} indexOf={(n) => people.indexOf(n)} size={32} avoid={C.white} twoLetter />
              <View style={{ flex: 1 }}>
                <View style={shareCardStyles.row}>
                  <Text style={[s.monoName, { flexShrink: 1 }]} numberOfLines={1}>{togetherName(receipts[p].members ?? [p])}</Text>
                  <LeaderDots />
                  <Text style={s.monoName}>{fmt(receipts[p].shareTotal, currency)}</Text>
                </View>
                <Text style={[receiptLineStyles.sub, s.mono]} numberOfLines={1}>{standingNote(receipts[p], currency)}</Text>
              </View>
            </View>
          </View>
        ))}
      </View>
      <ReceiptTotal mono label="Group total" amount={groupTotal} currency={currency} />
      {/* Who's already handed over what they owed, taken off as on a bill's receipt. */}
      {paidSoFar.length > 0 && (
        <Text style={s.paidLine}>{`${andList(paidSoFar.map((p) => p.name))} already paid ${fmt(paidSoFar.reduce((sum, p) => sum + p.amount, 0), currency)}`}</Text>
      )}

      {settlements.length ? (
        <View style={s.payRows}>
          <Divider style={receiptLineStyles.divider} />
          {payTargets.map((x, i) => (
            <View key={payees[i]} style={s.payBlock}>
              {settlements.filter((t) => t.to === payees[i]).map((t) => (
                <Marked key={`${t.from}→${t.to}`} bg={C.oweSoft}>{`${owesText(t)} ${fmt(t.amount, currency)}`}</Marked>
              ))}
              <View style={s.payRow}>
                {!!x.method && <PayLogo x={x} />}
                <Text style={[s.payRowTag, { flex: 1 }]} numberOfLines={2}>{payeeTag(x)}</Text>
              </View>
            </View>
          ))}
        </View>
      ) : (
        <StatusBox tone="settled" title="All settled" />
      )}
      <SplitWithTabRat />
    </>
  );
}

export function everyoneReceiptText(people: string[], receipts: Record<string, PersonReceipt>, settlements: Settlement[], currency: string | undefined, title: string, subtitle?: string) {
  const lines = [[title, subtitle].filter(Boolean).join(' — '), ''];
  for (const p of people) {
    const r = receipts[p];
    if (r) lines.push(`${togetherName(r.members ?? [p])}: share ${fmt(r.shareTotal, currency)} — ${standingNote(r, currency).toLowerCase()}`);
  }
  lines.push('');
  if (settlements.length === 0) lines.push('All settled');
  for (const t of settlements) lines.push(`${owesText(t)} ${fmt(t.amount, currency)}`);
  return lines.join('\n');
}

// -- Who owes who ----------------------------------------------------------------

const paymentNote = (x: SettlePayment) => (x.confirmed === false ? 'waiting to confirm' : '');

/** What the dashboard's WHO OWES WHO shares: the debts still open, then the payments already made. */
export function SettleReceiptContent({ settlements, payments, currency, title, subtitle }: {
  settlements: Settlement[];
  /** Newest first. */
  payments: SettlePayment[];
  currency?: string;
  title: string;
  subtitle?: string;
}) {
  return (
    <>
      <ShareCardHeader title={title} subtitle={subtitle} />

      <ReceiptSection label="Who owes who" />
      {settlements.length === 0 && <Text style={s.rSub}>All settled up</Text>}
      {settlements.map((t) => (
        <ReceiptLine key={`${t.from}→${t.to}`} name={owesText(t)} amount={t.amount} currency={currency} />
      ))}

      {payments.length > 0 && (
        <>
          <Divider style={s.rDivider} />
          <ReceiptSection label="Settled so far" />
          {payments.map((x) => (
            <ReceiptLine key={x.id} name={`${x.from} settled with ${x.to}`} sub={lineSub(x.date, paymentNote(x))} amount={x.amount} currency={currency} muted />
          ))}
        </>
      )}
    </>
  );
}

export function settleReceiptText(settlements: Settlement[], payments: SettlePayment[], currency: string | undefined, title: string, subtitle?: string) {
  const lines = [[title, subtitle].filter(Boolean).join(' — '), '', 'Who owes who'];
  if (settlements.length === 0) lines.push('  All settled up');
  for (const t of settlements) lines.push(`  ${owesText(t)} ${fmt(t.amount, currency)}`);
  if (payments.length) {
    lines.push('', 'Settled so far');
    for (const x of payments) lines.push(`  ${x.from} settled with ${x.to} ${fmt(x.amount, currency)}${paymentNote(x) ? ` (${paymentNote(x)})` : ''}`);
  }
  return lines.join('\n');
}

const STAMP_HEAD = 76;
// The receipt's closing text is DM Mono capitals; the cheese at the end of "split with tab rat" is the text's own height.
const END_FONT = 11;

const s = StyleSheet.create({
  // Tighter than a statement's lines: a bill's items run together like a printed receipt.
  monoLine: { paddingVertical: 4 },
  mono: { fontFamily: 'DMMono_400Regular', textTransform: 'uppercase' },
  monoName: { ...Type.cardDesc, color: '#1a1a1a', fontFamily: 'DMMono_400Regular', textTransform: 'uppercase' },
  // The bubble centred, the stamp at the receipt's right: pressed a little over the corner, as if by hand.
  personHead: { alignItems: 'center', justifyContent: 'center', height: 60, marginBottom: 8 },
  personStamp: { position: 'absolute', right: -4, top: -8 },
  ratRule: { borderTopWidth: 2, borderColor: C.textDim, marginBottom: 20 },
  paidLine: { fontFamily: 'DMMono_400Regular', fontSize: 12, color: C.textSub, textTransform: 'uppercase', paddingTop: 8 },
  payRows: { gap: 14, marginTop: 12 },
  payChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  // Set like the tip pop-up's "how it's calculated" line.
  pooledNote: { ...Type.cardDesc, color: C.textSub, marginTop: 8 },
  payBlock: { gap: 8 },
  markedRow: { flexDirection: 'row' },
  markedText: { fontFamily: 'DMMono_500Medium', fontSize: 15, color: C.text, textTransform: 'uppercase' },
  payRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  payRowTag: { fontFamily: 'DMMono_400Regular', fontSize: 12, color: C.textSub, textTransform: 'uppercase' },
  payeeLogo: { width: 32, height: 32, borderRadius: 16, borderWidth: 1, borderColor: C.border, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center' },
  payeeLogoUnknown: { borderStyle: 'dashed', borderColor: C.textSub },
  payeeUnknown: { ...Type.caption, color: C.textSub },
  splitWith: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, marginTop: 20 },
  splitWithText: { fontFamily: 'DMMono_400Regular', fontSize: END_FONT, lineHeight: END_FONT + 4, color: C.textSub, textTransform: 'uppercase' },
  splitWithCheese: { height: END_FONT + 2, width: (END_FONT + 2) * CHEESE_RATIO },
  rSection: { ...Type.fieldLabel, color: C.textSub, textTransform: 'uppercase', marginTop: 8 },
  rSub: { ...Type.caption, color: C.textSub },
  rDivider: { backgroundColor: '#eee', marginVertical: 4 },
  // The negative margin and fixed line height keep the pill from making its line any taller than the name beside it.
  rCountBadge: { borderRadius: 999, borderWidth: 1.5, paddingHorizontal: 4.5, marginVertical: -5.5, flexShrink: 0 },
  // QtyChip's colours (AddOnChips.tsx).
  rQtyBadge: { backgroundColor: C.oweSoft, borderColor: C.tripBg },
  rDivideBadge: { backgroundColor: C.border, borderColor: C.textDim },
  rCountText: { textTransform: 'uppercase', fontFamily: 'DMMono_500Medium', fontSize: 11, lineHeight: 16 },
  rQtyText: { color: C.oweFg },
  rDivideText: { color: C.textSub },
});
