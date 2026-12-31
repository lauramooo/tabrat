import { useEffect, useState } from 'react';
import Animated, { Easing, cancelAnimation, interpolate, useAnimatedStyle, useSharedValue, withRepeat, withTiming, type SharedValue } from 'react-native-reanimated';
import { StyleSheet, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { HouseholdAvatar } from '@/components/HouseholdAvatar';
import { balanceBg } from '@/components/BalanceCard';
import { BillTypeIcon, HomeTypeIcon, MoneyHandsArt, PayAppLogoIcon, PencilIcon, TripTypeIcon } from '@/components/FigmaIcons';
import { PressBtn } from '@/components/PressBtn';
import { useSettleDebt } from '@/components/SettleDebtsModal';
import { AskHowToPayButton, BigAmount, BigAmountInput, Button, SlideToConfirm, useCopy } from '@/components/design';
import { useAskHowToPay, usePayTargets } from '@/components/design/Receipts';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { fmt, parseAmount } from '@/utils/calculator';
import { lightHaptic, mediumHaptic, selectionHaptic } from '@/utils/haptics';
import { fromNames, owesText, toNames, togetherName } from '@/utils/households';
import { useNickname } from '@/utils/nicknames';
import { prettyHandle, useAllPayMethods, type PayMethod } from '@/utils/payMethods';
import { sameName, useMyName } from '@/utils/sortPeople';
import type { MyDebt } from '@/utils/useMyDebts';
import type { PaymentNotice } from '@/utils/useActivity';
import { useSplitStore } from '@/store/useSplitStore';
import { groupLook, kindOf } from '@/utils/groupKinds';

/** What was just recorded, for the paid step: who, how much, what's left, and how to take it back. */
export type SettledPayment = { debt: MyDebt; amount: number; left: number; undo: (() => void) | null };

/**
 * One debt settled from Home's Settle up sheet: the two of you joined by a line of cheese crumbs running from the
 * payer to the payee, who owes who and how much, big, with a pencil to settle part of it (the phone's keyboard, what's
 * left under it); View receipt (the tab it's on) and, when there's no app to pay them with, Ask how to pay, side by
 * side; for what you owe, a button per app they get paid with (its logo and handle, copied on a tap); and
 * Slide to settle.
 */
export function SettleDebtStep({ d, mine, between, background = C.bg, onPaid, onWhy, extra, onBackChange }: {
  d: MyDebt; mine: boolean;
  /** The sheet's colour, so neither bubble is drawn in it. */
  background?: string;
  /** Between two other rats on the tab or group: who owes who, in its blue. */
  between?: boolean;
  /** While the amount's being changed, the sheet's back chevron (back to the whole amount); null when it's not. */
  onBackChange?: (back: (() => void) | null) => void;
  /** Another button beside the tab's (what you're owed: Nudge). */
  extra?: React.ReactNode;
  onPaid: (p: SettledPayment) => void;
  /** The tab's or group's receipt. */
  onWhy: () => void;
}) {
  const nick = useNickname();
  const myName = useMyName();
  const settle = useSettleDebt();
  const index = (name: string) => Math.max(d.people.indexOf(name), 0);
  const owed = d.debt.amount;
  // Unset: the whole amount. The pencil opens the field; left empty it still pays it all.
  const [text, setText] = useState<string | null>(null);
  const typed = text ? parseAmount(text) || 0 : 0;
  const amount = typed > 0 ? typed : owed;
  const part = amount < owed - 0.005;
  const left = owed - amount;
  const pay = () => onPaid({ debt: d, amount, left, undo: settle(d, amount) });
  const editing = text !== null;
  useEffect(() => {
    onBackChange?.(editing ? () => { selectionHaptic(); setText(null); } : null);
    return () => onBackChange?.(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);

  // How the person you owe gets paid, or a way to ask them.
  const about = { kind: d.kind, id: d.itemId, name: d.itemName };
  const ask = useAskHowToPay(d.currency, about);
  const [payee] = usePayTargets(mine ? [{ name: d.debt.to, amount: owed, all: d.debt.toAll }] : [], index, d.accounts);
  const all = useAllPayMethods(payee?.userId);
  const methods: PayOption[] = (all.length ? all : payee?.method ? [{ ...payee.method, preferred: true }] : []).sort((a, b) => Number(b.preferred) - Number(a.preferred));
  const canAsk = mine && !methods.length && !!payee && (!!payee.userId || !!payee.guest);

  return (
    <View style={s.whole}>
      <View style={s.pair}>
        <HouseholdAvatar names={fromNames(d.debt)} indexOf={index} size={72} avoid={background} />
        <CrumbTrail />
        <HouseholdAvatar names={toNames(d.debt)} indexOf={index} size={72} avoid={background} />
      </View>
      <View style={s.what}>
        <Text style={s.who} numberOfLines={1}>{owesText(d.debt, { me: myName, nick })}</Text>
        {text === null ? (
          <View style={s.amountRow}>
            <BigAmount amount={owed} currency={d.currency} beside={PENCIL + Spacing.sm} />
            <PressBtn onPress={() => { selectionHaptic(); setText(''); }} noShadow hitSlop={12} activeOpacity={0.6}
              accessibilityRole="button" accessibilityLabel="Settle part of it">
              <PencilIcon color={C.text} size={PENCIL} />
            </PressBtn>
          </View>
        ) : (
          <>
            <BigAmountInput value={text} onChangeText={setText} currency={d.currency} autoFocus placeholder={owed.toFixed(2)} />
            {/* Paying more than owed isn't refused: the extra is owed back the other way. */}
            <Text style={s.left}>{left >= -0.005 ? `${fmt(Math.max(left, 0), d.currency)} left` : `${fmt(-left, d.currency)} over, owed back`}</Text>
          </>
        )}
      </View>
      {/* Changing the amount, just the amount: back is the sheet's chevron. */}
      {!editing && (
        <View style={s.chips}>
          <Button variant="secondary" size="small" label="View receipt" icon={<BillTypeIcon color={C.text} size={14} />}
            onPress={() => { lightHaptic(); onWhy(); }} />
          {canAsk && <AskHowToPayButton onPress={() => { void ask(payee); }} />}
          {/* For what you owe, how they get paid: an app each (their favourite first), its logo and handle; tapped, the handle's copied. */}
          {mine && methods.map((m) => <PayHandleButton key={m.app} method={m} whose={payee?.label ? nick(payee.name) : undefined} />)}
          {/* A household: paying any of them pays them all, so the others' apps too. */}
          {mine && d.accounts.filter((x) => x.name !== payee?.name).map((x) => <PayHandles key={x.userId} userId={x.userId} whose={nick(x.name)} />)}
          {extra}
        </View>
      )}
      {/* Tab Rat only keeps the record: the money goes however they already pay each other. */}
      <Text style={s.noMoney}>{NO_MONEY}</Text>
      <SlideToConfirm label={mine ? `Slide to settle ${part ? fmt(amount, d.currency) : ''}`.trim() : `Slide to mark ${part ? `${fmt(amount, d.currency)} ` : ''}settled`} onConfirm={pay} />
    </View>
  );
}

// Over every slide to settle and payment notice: the app keeps the record, it never moves money.
const NO_MONEY = "Tab Rat doesn’t transfer money, it just keeps track.";

type PayOption = PayMethod & { preferred: boolean };

// The pencil beside the amount.
const PENCIL = 22;

// The hands holding money over All settled!
const HANDS_W = 170;

// How many crumbs make the trail.
const CRUMB_COUNT = 7;
// A crumb as the opening screen drops off the cheese: round, yellow, with the cheese's black edge.
const CRUMB = 9;

/**
 * Between the payer (left) and the payee (right): a single line of cheese crumbs, the opening screen's crumb, a
 * glint running along them from the payer to the payee, over and over, so it reads as the money's way.
 */
function CrumbTrail() {
  const t = useSharedValue(0);
  useEffect(() => {
    t.set(withRepeat(withTiming(1, { duration: 1600, easing: Easing.linear }), -1));
    return () => cancelAnimation(t);
  }, [t]);
  return (
    <View style={s.trail}>
      {Array.from({ length: CRUMB_COUNT }, (_, i) => <Crumb key={i} at={i / (CRUMB_COUNT - 1)} t={t} />)}
    </View>
  );
}

function Crumb({ at, t }: { at: number; t: SharedValue<number> }) {
  const style = useAnimatedStyle(() => {
    // How close the glint (sweeping a little past both ends, so it clears one before the next round) is to this crumb.
    const near = 1 - Math.min(Math.abs(t.get() * 1.4 - 0.2 - at) / 0.18, 1);
    return { opacity: interpolate(near, [0, 1], [0.5, 1]), transform: [{ scale: 1 + near * 0.35 }] };
  });
  return <Animated.View style={[s.crumb, style]} />;
}

/** Every app one rat of a household gets paid with. */
function PayHandles({ userId, whose }: { userId: string; whose: string }) {
  return useAllPayMethods(userId).map((m) => <PayHandleButton key={m.app} method={m} whose={whose} />);
}

/** One app they get paid with, as View receipt's button beside it: the app's logo and the handle. Tapped, the handle's copied. */
function PayHandleButton({ method, whose }: { method: PayMethod; /** Said before the handle, when there's more than one rat to pay. */ whose?: string }) {
  const { copied, copy } = useCopy();
  return (
    <Button variant="secondary" size="small" keepCase label={whose ? `${whose} · ${prettyHandle(method.handle)}` : prettyHandle(method.handle)} icon={<PayAppLogoIcon app={method.app} size={14} />}
      copied={copied} onPress={() => { void copy(method.handle); }} />
  );
}

/**
 * The payment recorded: the sheet pink when it was you paying, else green (`paidSide`), the rat's hands holding up money over what's still to go (or that it's settled),
 * how much you settled with whom (both bold) for what, Undo settle to take it back, and Done.
 */
export function PaidStep({ paid, onDone, onUndo }: { paid: SettledPayment; onDone: () => void; onUndo: () => void }) {
  const nick = useNickname();
  const { debt: d, amount, left } = paid;
  const myName = useMyName();
  const mine = useIsMine(d);
  const toMe = !!myName && sameName(d.debt.to, myName);
  const from = togetherName(fromNames(d.debt), nick);
  const to = togetherName(toNames(d.debt), nick);
  const bold = (words: string) => <Text style={s.paidBold}>{words}</Text>;
  return (
    <DoneStep title={left > 0.005 ? `${fmt(left, d.currency)} to go` : 'All settled!'}
      art={<MoneyHandsArt width={HANDS_W} color={C.text} fillColor={C.bg} moneyColor={C.successSoft} fadeColor={balanceBg(paidSide(d, myName))} />}
      text={<>You settled {bold(fmt(amount, d.currency))} {mine || toMe ? <>with {bold(mine ? to : from)}</> : <>between {bold(from)} and {bold(to)}</>} for {d.itemName}.</>}
      undoLabel="Undo settle" onDone={onDone} onUndo={paid.undo ? onUndo : undefined} />
  );
}

/**
 * The sheet's words after something's done: big words, what happened (and a smaller `note` under it), then Done, the
 * primary one, on the right, and the way to take it back (`undoLabel`), when it can be, to its left.
 */
export function DoneStep({ art, title, text, note, undoLabel = 'Undo', onDone, onUndo }: {
  /** A drawing over the big words, which sit just under where it fades out. */
  art?: React.ReactNode;
  title: string; text: React.ReactNode; note?: string; undoLabel?: string; onDone: () => void; onUndo?: () => void;
}) {
  return (
    <View style={s.paid}>
      {!!art && <View style={s.art} pointerEvents="none">{art}</View>}
      <Text style={s.paidTitle} numberOfLines={1} adjustsFontSizeToFit>{title}</Text>
      <View>
        <Text style={s.paidText}>{text}</Text>
        {!!note && <Text style={s.doneNote}>{note}</Text>}
      </View>
      <View style={s.answer}>
        {!!onUndo && <Button variant="secondary" size="small" label={undoLabel} onPress={() => { selectionHaptic(); onUndo(); }} />}
        <Button variant="primary" size="small" label="Done" onPress={onDone} />
      </View>
    </View>
  );
}

/**
 * A payment someone else recorded to you, opened from its row on the Activity tab: them and you joined by the crumbs,
 * what they say, the amount big and the group it's on. It already counts; I got paid closes the notice, and
 * "I wasn't paid" takes the payment off; See full trip / home opens the group. The no-money line under the answers,
 * as a footnote.
 */
export function PaymentNoticeStep({ item, onGotIt, onDidntGet, onOpenGroup }: {
  item: PaymentNotice; onGotIt: () => void; onDidntGet: () => void; onOpenGroup?: () => void;
}) {
  const GroupIcon = item.group.type === 'trip' ? TripTypeIcon : HomeTypeIcon;
  const nick = useNickname();
  const myName = useMyName();
  const people = useSplitStore((st) => (item.group.type === 'trip'
    ? st.trips.find((g) => g.id === item.group.id)?.people
    : st.homes.find((g) => g.id === item.group.id)?.members) ?? []);
  const index = (name: string) => Math.max(people.findIndex((p) => sameName(p, name)), 0);
  // What the group calls itself: "See full event".
  const noun = useSplitStore((st) => groupLook(kindOf(item.group.type, item.group.type === 'trip'
    ? st.trips.find((g) => g.id === item.group.id)
    : st.homes.find((g) => g.id === item.group.id))).noun);
  const me = myName ?? '';
  return (
    <View style={s.whole}>
      <View style={s.pair}>
        <Avatar name={item.from} index={index(item.from)} size={72} avoid={C.yellow} />
        <CrumbTrail />
        <Avatar name={me} index={index(me)} size={72} avoid={C.yellow} />
      </View>
      <View style={s.what}>
        <Text style={s.who} numberOfLines={1}>{nick(item.from)} says they paid you</Text>
        <BigAmount amount={item.amount} currency={item.currency} />
        <Text style={s.left} numberOfLines={1}>On {item.group.name}</Text>
      </View>
      {/* As the settle step's View receipt: the whole of what it's on, a tap away. */}
      {!!onOpenGroup && (
        <View style={s.chips}>
          <Button variant="secondary" size="small" label={`See full ${noun}`} icon={<GroupIcon color={C.text} size={14} />}
            onPress={() => { lightHaptic(); onOpenGroup(); }} />
        </View>
      )}
      <View style={s.answer}>
        <Button variant="secondary" size="small" label="I wasn't paid" onPress={() => { mediumHaptic(); onDidntGet(); }} />
        <Button variant="black" size="small" label="I got paid" onPress={() => { selectionHaptic(); onGotIt(); }} />
      </View>
      <Text style={[s.noMoney, s.footnote]}>{NO_MONEY}</Text>
    </View>
  );
}

/** Whose balance card a payment made is coloured as: pink for one you made, green for one made to you (or between two others). */
export const paidSide = (d: MyDebt, myName: string | null | undefined) => (!!myName && sameName(d.debt.from, myName) ? 'owe' : 'owed');

function useIsMine(d: MyDebt) {
  const myName = useMyName();
  return !!myName && sameName(d.debt.from, myName);
}

const s = StyleSheet.create({
  whole: { gap: Spacing.lg },
  // The two bubbles with the crumbs between them.
  pair: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.xl },
  trail: { flex: 1, maxWidth: 150, marginHorizontal: Spacing.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  // The edge as thick as the opening screen's crumb has it, against its size.
  crumb: { width: CRUMB, height: CRUMB, borderRadius: CRUMB / 2, backgroundColor: C.yellow, borderWidth: 2, borderColor: C.text },
  what: { alignItems: 'center', gap: Spacing.xs },
  who: { ...Type.labelMedium, color: C.text },
  // The pencil's bottom on the amount's baseline (a view's baseline is its bottom edge).
  amountRow: { flexDirection: 'row', alignItems: 'baseline', gap: Spacing.sm },
  left: { ...Type.pillLabel, color: C.textTint },
  // Over the slider: that the app records a payment, it doesn't make one.
  // Got it the main one, on the right, as a footer has it.
  answer: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.sm },
  footnote: { marginBottom: 0 },
  noMoney: { ...Type.caption, color: C.textTint, textAlign: 'center', marginBottom: -Spacing.sm },
  // The tab and Ask how to pay (or Nudge) on one line.
  chips: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: Spacing.sm },


  // Big words in the middle of the sheet, as Squeak! has them.
  paid: { gap: Spacing.lg, paddingTop: Spacing.sm },
  art: { alignItems: 'center', marginBottom: -HANDS_W * 0.2 },
  paidTitle: { ...Type.hero, color: C.text, textAlign: 'center' },
  paidText: { ...Type.bodySmall, color: C.text, textAlign: 'center', marginTop: -Spacing.md },
  paidBold: { ...Type.bodySmall, fontFamily: 'Poppins_700Bold', color: C.text },
  // Under what happened, in the muted line the no-money note has.
  doneNote: { ...Type.caption, color: C.textTint, textAlign: 'center', marginTop: Spacing.xs },
});
