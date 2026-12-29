import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { HouseholdAvatar } from '@/components/HouseholdAvatar';
import { AutoNudgeToggle } from '@/components/AutoNudgeToggle';
import { BellIcon, SendIcon } from '@/components/FigmaIcons';
import { useSendText } from '@/components/ShareCodeModal';
import { joinInviteMessage } from '@/utils/joinCode';
import { BottomSheet, Button, Chevron, EmptyHint, ListRow, ListRowFigure, ListRows, useShowToast, PopupScrollView } from '@/components/design';
import { RAT_BUBBLE } from '@/components/RatBubble';
import { PeekingRat, peekSize } from '@/components/GameParts';
import { DoneStep, PaymentNoticeStep, PaidStep, SettleDebtStep, type SettledPayment } from '@/components/SettleUpSteps';
import { balanceBg } from '@/components/BalanceCard';
import { usePaymentNotices, type PaymentNotice } from '@/utils/useActivity';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Radius, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { canRemind, remindedPrefix, sendReminders } from '@/lib/reminders';
import { useSplitStore } from '@/store/useSplitStore';
import { fmt } from '@/utils/calculator';
import { fmtMonthDay } from '@/utils/date';
import { errorMessage } from '@/utils/errors';
import { mediumHaptic } from '@/utils/haptics';
import { fromNames, owesText, toNames } from '@/utils/households';
import { useNickname } from '@/utils/nicknames';
import { sameName, useMyName } from '@/utils/sortPeople';
import type { Settlement } from '@/utils/calculator';
import { useMyBalances } from '@/utils/useMyBalances';
import { useItemDebts, type MyDebt } from '@/utils/useMyDebts';

// A nudge can go again this long after the last one.
const NUDGE_GAP_MS = 24 * 60 * 60 * 1000;

/**
 * Where nudging these debts stands: the ones that can be nudged now (on Tab Rat, not nudged in the last 24 hours),
 * when the last nudge went, and how many hours until the next can go when none can yet. `now` is fixed when the
 * caller first draws: a nudge sent moves on to Squeak!, so it needn't tick.
 */
export function useNudgeState(debts: MyDebt[]) {
  const activity = useSplitStore((st) => st.activity);
  const [now] = useState(Date.now);
  // Newest first, so the first match is a debt's last nudge.
  const lastOf = (d: MyDebt) => (activity ?? []).find((a) => a.id.startsWith(remindedPrefix(d)))?.at;
  const remindable = debts.filter(canRemind);
  const waits = remindable.map((d) => { const l = lastOf(d); return l ? new Date(l).getTime() + NUDGE_GAP_MS - now : 0; });
  const ready = remindable.filter((_, i) => waits[i] <= 0);
  const lasts = remindable.map(lastOf).filter((x): x is number => x != null).sort((a, b) => a - b);
  const last = lasts[lasts.length - 1];
  const waitHours = ready.length ? 0 : Math.ceil(Math.min(...waits, Infinity) / (60 * 60 * 1000));
  const line = !last ? undefined
    : `Last nudged ${nudgeDay(last, now)}${waitHours > 0 ? ` · can nudge again in ${waitHours} ${waitHours === 1 ? 'hour' : 'hours'}` : ''}`;
  return { remindable: remindable.length > 0, ready, last, waitHours, line };
}

/** When a nudge went, short: "today", "yesterday", else "Dec 20". */
function nudgeDay(at: number, now: number) {
  const day = (ms: number) => new Date(ms).toDateString();
  if (day(at) === day(now)) return 'today';
  if (day(at) === day(now - 24 * 60 * 60 * 1000)) return 'yesterday';
  return fmtMonthDay(new Date(at));
}

/** Sends the nudge Squeak! was holding, once: a nudge that didn't go says so in a toast, as the sheet may be gone. */
function sendUnsent(unsent: React.RefObject<MyDebt[] | null>, sender: React.RefObject<{ myName: string | null | undefined; showToast: ReturnType<typeof useShowToast> }>) {
  const debts = unsent.current;
  unsent.current = null;
  const { myName, showToast } = sender.current;
  if (!debts?.length || !myName) return;
  sendReminders(debts, myName).catch((e) => showToast({ message: errorMessage(e, 'Could not send the nudge'), Icon: BellIcon }));
}

/** Squeak!'s line: who got nudged, about how much, on which tabs. */
function squeakText(debts: MyDebt[], nick: (name: string) => string) {
  const amount = fmt(debts.reduce((n, d) => n + d.debt.amount, 0), debts[0]?.currency);
  const names = joinNames([...new Set(debts.flatMap((d) => fromNames(d.debt).map(nick)))]);
  const tabs = joinNames([...new Set(debts.map((d) => d.itemName))]);
  return `${names} got ${debts.length === 1 ? 'a nudge' : 'nudges'} about ${amount} for ${tabs}.`;
}

/** "Sam", "Sam and Jo", "Sam, Jo and Max". */
const joinNames = (names: string[]) => names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
// What the sheet shows: every debt, one debt's slide to settle, the payment just made, or the nudge just sent.
export type SettleUpStep = { to: 'list' } | { to: 'nudge'; debts: MyDebt[] } | { to: 'settle'; keys: string[] } | { to: 'paid'; paid: SettledPayment; /** The debts being settled, to carry on with the next. */ keys: string[] } | { to: 'squeak'; debts: MyDebt[]; /** Where Undo goes back to; unset, Undo closes the sheet. */ from?: SettleUpStep }
  // A payment someone else recorded to you (from its Activity row); then one just taken off ("I wasn't paid"), with Undo.
  | { to: 'notice'; ids: string[] } | { to: 'takenOff'; item: PaymentNotice; ids: string[] };

const PEEK_RAT = 150;

/**
 * Home's balance card opened, from the bottom (`BottomSheet`, one of the exceptions to centred pop-ups): a `ListRow`
 * per open debt, as Home's tabs and the Rats tab list theirs — their bubble, who owes who, the tab, the amount and a chevron. Tapping one opens its slide to settle, where its receipt, how to pay
 * them, Nudge and Ask how to pay are. Settling and nudging stay in the sheet, a step with a back chevron to the list: the debt's slide to settle
 * (`SettleDebtStep`; the pencil changes the amount, the back chevron undoes that), then the sheet turned yellow under the
 * peeking rat with what's still to go and Undo (`PaidStep`); or — the nudge sent — yellow too: Squeak!, and when the
 * next one can go. The Activity tab opens it on a payment someone else recorded to you (`PaymentNoticeStep`), yellow:
 * I got paid closes the notice; I wasn't paid takes the payment off (Taken off, with Undo).
 */
export function BalanceDetailsModal({ owedToMe, iOwe, others = [], initialStep, onOpen, onOpenGroup, onClose }: {
  owedToMe: MyDebt[]; iOwe: MyDebt[];
  /** On one tab or group's sheet: what two other rats owe each other there, to mark settled too. */
  others?: MyDebt[];
  /** Back from a receipt: the step it was opened from. */
  initialStep?: SettleUpStep;
  /** The tab's or group's receipt peek, as tapping it on Home; `step` is what to come back to. */
  onOpen: (d: MyDebt, step: SettleUpStep) => void;
  /** A payment notice's See full trip / home: the group it's on, once the sheet has gone. */
  onOpenGroup?: (group: PaymentNotice['group']) => void;
  onClose: () => void;
}) {
  const [step, setStep] = useState<SettleUpStep>(initialStep ?? { to: 'list' });
  const nick = useNickname();
  // While a debt's amount is being changed, the back chevron goes back to the whole amount instead.
  const [stepBack, setStepBack] = useState<(() => void) | null>(null);
  const notices = usePaymentNotices();
  const { dismissPaymentNotices, removeTripPayment, removeHomePayment, restoreTripPayment, restoreHomePayment } = useSplitStore();
  const noticing = step.to === 'notice' ? notices.find((c) => step.ids.includes(c.id)) : undefined;
  // On to the next notice, or the sheet's work is done.
  const nextNotice = (ids: string[], close: () => void, except?: string) =>
    (notices.some((c) => c.id !== except && ids.includes(c.id)) ? setStep({ to: 'notice', ids }) : close());
  const takeOff = (n: PaymentNotice) => {
    dismissPaymentNotices([n.id]);
    if ('tripId' in n.payment) removeTripPayment(n.id); else removeHomePayment(n.id);
  };
  const putBack = (n: PaymentNotice) => {
    const p = n.payment;
    if ('tripId' in p) restoreTripPayment(p); else restoreHomePayment(p);
  };
  const all = [...owedToMe, ...iOwe, ...others];
  const back = () => setStep({ to: 'list' });
  // A nudge on Squeak! isn't sent yet: it goes when the sheet's left that way (Done, back, closed), and Undo takes it back unsent.
  const myName = useMyName();
  const showToast = useShowToast();
  const unsent = useRef<MyDebt[] | null>(initialStep?.to === 'squeak' ? initialStep.debts : null);
  const sender = useRef({ myName, showToast });
  useEffect(() => { sender.current = { myName, showToast }; });
  const sendNow = () => sendUnsent(unsent, sender);
  useEffect(() => () => sendUnsent(unsent, sender), []);
  const squeak = (debts: MyDebt[], from: SettleUpStep) => { unsent.current = debts; setStep({ to: 'squeak', debts, from }); };
  // The first of the debts being settled that's still open (the card's Settle up can bring several, one at a time).
  // In the keys' own order, so a card behind brought forward (its key put first) is the one settled.
  const settling = step.to === 'settle' ? step.keys.map((k) => all.find((d) => d.key === k)).find((d) => !!d) : undefined;
  const mineOf = (d: MyDebt) => iOwe.some((x) => x.key === d.key);
  const sideOf = (d: MyDebt): DebtSide => (mineOf(d) ? 'owe' : others.some((x) => x.key === d.key) ? 'between' : 'owed');
  // Yellow for a nudge sent or a payment made; the slide to settle in its balance card's pink (you owe) or green
  // (you're owed); the list, and a debt between two others, on the page's colour.
  const settleSide = settling ? sideOf(settling) : undefined;
  const background = step.to === 'squeak' || step.to === 'paid' || step.to === 'notice' || step.to === 'takenOff' ? C.yellow
    : settleSide && settleSide !== 'between' ? balanceBg(settleSide) : undefined;
  // Opened straight on settling (Home's balance card), the settle step is the sheet: no list to go back to.
  const [openedOnSettle] = useState(initialStep?.to === 'settle');
  // Back to the list only when there's a list to go back to.
  const onBack = stepBack ?? (step.to === 'list' || step.to === 'paid' || step.to === 'notice' || step.to === 'takenOff' || step.to === 'nudge' || (step.to === 'squeak' && !all.length) || (step.to === 'settle' && (all.length < 2 || openedOnSettle)) ? undefined
    : step.to === 'squeak' ? () => { sendNow(); back(); } : back);
  return (
    <BottomSheet title={step.to === 'list' ? 'Settle up' : step.to === 'nudge' ? 'Nudge' : undefined} onBack={onBack} background={background} onClose={() => { sendNow(); onClose(); }}
      peek={step.to === 'paid' ? { art: <PeekingRat width={PEEK_RAT} />, above: peekSize(PEEK_RAT).above } : undefined}>
      {(close) => step.to === 'squeak' ? (
        // As a payment made: the same yellow card, who got it about what, when the next can go, Undo nudge and Done.
        <DoneStep title="Squeak!" text={squeakText(step.debts, nick)} note="You can nudge again in 24 hours" undoLabel="Undo nudge"
          onDone={() => { sendNow(); if (all.length) back(); else close(); }}
          onUndo={() => { unsent.current = null; if (step.from) setStep(step.from); else close(); }} />
      ) : step.to === 'nudge' ? (
        <NudgeStep debts={step.debts} onSent={(debts) => squeak(debts, step)} />
      ) : step.to === 'paid' ? (
        // Done: on to the next debt being settled, else the list while anything's still open, else the sheet's work is done.
        <PaidStep paid={step.paid}
          onDone={() => (all.some((d) => step.keys.includes(d.key)) ? setStep({ to: 'settle', keys: step.keys }) : all.length ? back() : close())}
          onUndo={() => { step.paid.undo?.(); setStep({ to: 'settle', keys: [step.paid.debt.key, ...step.keys] }); }} />
      ) : step.to === 'takenOff' ? (
        // Undo puts the payment back as it was; Done goes on to the next notice.
        <DoneStep title="Taken off" text={`${nick(step.item.from)}'s ${fmt(step.item.amount, step.item.currency)} on ${step.item.group.name} is off, so they owe it again.`}
          onDone={() => nextNotice(step.ids, close)}
          onUndo={() => { putBack(step.item); nextNotice(step.ids, close); }} />
      ) : step.to === 'notice' ? (
        noticing
          ? <PaymentNoticeStep key={noticing.id} item={noticing}
              onGotIt={() => { dismissPaymentNotices([noticing.id]); nextNotice(step.ids, close, noticing.id); }}
              onDidntGet={() => { takeOff(noticing); setStep({ to: 'takenOff', item: noticing, ids: step.ids }); }}
              onOpenGroup={onOpenGroup ? () => close(() => onOpenGroup(noticing.group)) : undefined} />
          : <EmptyHint text="Nothing new" />
      ) : step.to === 'settle' ? (
        settling
          ? <SettleDebtStep key={settling.key} d={settling} mine={mineOf(settling)} between={sideOf(settling) === 'between'} background={background} onBackChange={(b) => setStepBack(() => b)}
              extra={sideOf(settling) !== 'owed' ? undefined : <NudgeChip d={settling} onSqueak={() => squeak([settling], step)} />}
              onPaid={(paid) => setStep({ to: 'paid', paid, keys: step.keys })} onWhy={() => close(() => onOpen(settling, step))} />
          : <EmptyHint text="All settled up" />
      ) : (
        // A row per debt, as Home's tabs and the Rats tab list theirs; tapped, its slide to settle, the back chevron to here.
        <PopupScrollView style={s.scroll} showsVerticalScrollIndicator={false}>
          <View style={s.rows}>
            <ListRows>
              {[...owedToMe.map((d) => [d, 'owed'] as const), ...iOwe.map((d) => [d, 'owe'] as const), ...others.map((d) => [d, 'between'] as const)].map(([d, side]) => (
                <DebtRow key={d.key} d={d} side={side} onPress={() => setStep({ to: 'settle', keys: [d.key] })} />
              ))}
            </ListRows>
          </View>
        </PopupScrollView>
      )}
    </BottomSheet>
  );
}

/**
 * Settle on one tab, trip or home (its footer's Settle, its receipt peek's, a rat's page): Home's Settle up sheet on
 * just the debts there — straight to the slide to settle when there's only one. `mineOnly` leaves out what two other
 * rats owe each other (a peek or a rat's page is about you). `settlement`: a home's Balance on another month.
 */
export function SettleUpSheet({ itemId, settlement, mineOnly, withRat, onOpen, onClose }: {
  itemId: string | null | undefined;
  settlement?: Settlement[];
  mineOnly?: boolean;
  /** Only what's between you and this rat. */
  withRat?: string;
  /** View receipt; unset, it just closes the sheet (the tab or group behind is the receipt). */
  onOpen?: (d: MyDebt) => void;
  onClose: () => void;
}) {
  const debts = useItemDebts(useMyBalances(), itemId, settlement);
  return <SettleUpOn owedToMe={debts.owedToMe} iOwe={debts.iOwe} others={mineOnly || withRat ? [] : debts.others} withRat={withRat} onOpen={onOpen} onClose={onClose} />;
}

/** Home's Settle up sheet on these debts, opening straight on the one when there's only one. */
export function SettleUpOn({ owedToMe, iOwe, others = [], withRat, onOpen, onClose }: {
  owedToMe: MyDebt[]; iOwe: MyDebt[]; others?: MyDebt[]; withRat?: string;
  onOpen?: (d: MyDebt) => void; onClose: () => void;
}) {
  const withThem = (d: MyDebt) => !withRat || [...fromNames(d.debt), ...toNames(d.debt)].some((n) => sameName(n, withRat));
  const owed = owedToMe.filter(withThem);
  const owe = iOwe.filter(withThem);
  const all = [...owed, ...owe, ...others];
  const [initialStep] = useState<SettleUpStep>(all.length === 1 ? { to: 'settle', keys: [all[0].key] } : { to: 'list' });
  return <BalanceDetailsModal owedToMe={owed} iOwe={owe} others={others} initialStep={initialStep} onOpen={(d) => onOpen?.(d)} onClose={onClose} />;
}

/**
 * The one Nudge, wherever it's opened (a tab's or group's More options, its receipt peek, a rat's page, a group's
 * balance card): Home's sheet on who's being reminded, then the yellow Squeak! as Home's card has it.
 */
export function NudgeSheet({ debts, onClose }: { debts: MyDebt[]; onClose: () => void }) {
  const [initialStep] = useState<SettleUpStep>({ to: 'nudge', debts });
  return <BalanceDetailsModal owedToMe={[]} iOwe={[]} initialStep={initialStep} onOpen={() => {}} onClose={onClose} />;
}

/**
 * Who'll be reminded, a line each: their bubble, who owes you on what, and how much, with when they were last nudged —
 * or, for a rat not on Tab Rat yet, Invite (the group's code). Then Tab Rat's weekly nudges, and Nudge for everyone
 * who can be nudged now.
 */
function NudgeStep({ debts, onSent }: { debts: MyDebt[]; onSent: (debts: MyDebt[]) => void }) {
  const nudging = useNudgeState(debts);
  const { send: sendText, ways } = useSendText();
  // Squeak! next; the nudge itself goes once that's left (see `unsent`).
  const nudge = () => { mediumHaptic(); onSent(nudging.ready); };
  const count = nudging.ready.length;
  return (
    <View style={s.nudge}>
      <PopupScrollView style={s.scroll} contentContainerStyle={s.list} showsVerticalScrollIndicator={false}>
        {debts.map((d) => (
          <NudgeLine key={d.key} d={d} onInvite={d.joinCode && !canRemind(d) ? () => sendText(joinInviteMessage(d.kind, d.joinCode!, d.itemName)) : undefined} />
        ))}
        {debts.length === 0 && <EmptyHint text="Nobody owes you here" />}
      </PopupScrollView>
      <AutoNudgeToggle debts={debts} />
      {/* Where the invite goes when the device has no share sheet of its own (some web browsers). */}
      {!!ways && <View style={s.buttons}>{ways}</View>}
      {!!nudging.line && !count && <Text style={[s.note, s.nudgeInfo, { color: C.textSub }]}>{nudging.line}</Text>}
      <View style={s.buttons}>
        <Button variant="primary" size="small" label={count > 1 ? `Nudge ${count} rats` : 'Nudge'} icon={<BellIcon color={C.text} />}
          disabled={!count} onPress={nudge} />
      </View>
    </View>
  );
}

/** One rat on the Nudge step, in the green of what you're owed. */
function NudgeLine({ d, onInvite }: { d: MyDebt; onInvite?: () => void }) {
  const nick = useNickname();
  const myName = useMyName();
  const nudging = useNudgeState([d]);
  return (
    <View style={[s.card, s.nudgeCard]}>
      <View style={s.top}>
        <HouseholdAvatar names={fromNames(d.debt)} indexOf={(n) => d.people.indexOf(n)} size={48} avoid={C.billBg} />
        <View style={s.text}>
          <View style={s.headRow}>
            <Text style={s.name} numberOfLines={2}>{owesText(d.debt, { me: myName, nick })}</Text>
            <Text style={s.amount} numberOfLines={1}>{fmt(d.debt.amount, d.currency)}</Text>
          </View>
          <Text style={s.sub} numberOfLines={1}>{d.itemName}</Text>
        </View>
      </View>
      {!canRemind(d) ? (
        <View style={s.guestRow}>
          <Text style={[s.note, { color: C.billFg, flex: 1 }]}>{"Not on Tab Rat yet, so there's no one to nudge"}</Text>
          {!!onInvite && <Button variant="secondary" size="small" label="Invite" style={{ alignSelf: 'center' }} icon={<SendIcon color={C.text} size={14} />} onPress={onInvite} />}
        </View>
      ) : !!nudging.line && <Text style={[s.note, { color: C.billFg }]}>{nudging.line}</Text>}
    </View>
  );
}

/** On the settle step for what you're owed, beside the tab's button: Nudge them, when they can be nudged now; then Squeak! */
function NudgeChip({ d, onSqueak }: { d: MyDebt; onSqueak: () => void }) {
  const nudging = useNudgeState([d]);
  if (!nudging.ready.length) return null;
  return <Button variant="secondary" size="small" label="Nudge" icon={<BellIcon color={C.text} />} onPress={() => { mediumHaptic(); onSqueak(); }} />;
}

/** Whose debt a card is: yours, owed to you, or between two other rats on the tab or group. */
type DebtSide = 'owe' | 'owed' | 'between';
// A row's amount, as Home's rows: the bright red for what you owe, the bright green for what you're owed.
const SIDE_AMOUNT: Record<DebtSide, string> = { owe: C.errorText, owed: C.successText, between: C.text };

function DebtRow({ d, side, onPress }: { d: MyDebt; side: DebtSide; onPress: () => void }) {
  const mine = side === 'owe';
  const nick = useNickname();
  const myName = useMyName();
  const others = mine ? toNames(d.debt) : fromNames(d.debt);
  return (
    // A guest's bubble kept off the sheet's colour.
    <ListRow lead={<HouseholdAvatar names={others} indexOf={(n) => d.people.indexOf(n)} size={RAT_BUBBLE} avoid={C.bg} />} onPress={onPress}
      title={owesText(d.debt, { me: myName, nick })}
      sub={d.itemName}
      right={(
        <View style={s.rowRight}>
          <ListRowFigure amount={fmt(d.debt.amount, d.currency)} amountStyle={{ color: SIDE_AMOUNT[side] }} />
          <Chevron direction="right" />
        </View>
      )} />
  );
}

const s = StyleSheet.create({
  scroll: { flexGrow: 0, flexShrink: 1 },
  list: { gap: Spacing.md },
  // ListRow keeps the page margin itself: out to the sheet's edges, so its rows line up with everything else in it.
  rows: { marginHorizontal: -Spacing.screen },
  rowRight: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  card: { gap: Spacing.md, padding: Spacing.lg },
  top: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  text: { flex: 1, gap: 2 },
  name: { ...Type.button, color: C.text, flex: 1 },
  sub: { ...Type.cardDesc, color: C.textSub },
  amount: { ...Type.h2, color: C.text },
  // At the card's right, the main (black) one last.
  buttons: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, alignSelf: 'flex-end' },
  note: { ...Type.caption },
  // Its own line under the buttons, at the right as they are.
  nudgeInfo: { alignSelf: 'flex-end' },
  error: { ...Type.note, color: C.errorText },

  // The nudge sent: big words in the middle of the yellow sheet, when the next can go, and Done.
  nudge: { gap: Spacing.md },
  nudgeCard: { backgroundColor: C.billBg, borderRadius: Radius.lg },
  guestRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
});
