import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { HouseholdAvatar } from '@/components/HouseholdAvatar';
import { BellIcon, ClockIcon, SendIcon } from '@/components/FigmaIcons';
import { guestNudgeMessage } from '@/utils/joinCode';
import { BottomSheet, Button, Chevron, EmptyHint, ListRow, ListRowFigure, ListRows, useCopy, useShowToast, PopupScrollView } from '@/components/design';
import { RAT_BUBBLE } from '@/components/RatBubble';
import { DoneStep, PaymentNoticeStep, PaidStep, paidSide, SettleDebtStep, type SettledPayment } from '@/components/SettleUpSteps';
import { balanceBg } from '@/components/BalanceCard';
import { usePaymentNotices, type PaymentNotice } from '@/utils/useActivity';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { canRemind, remindedPrefix, sendReminders } from '@/lib/reminders';
import { useSplitStore } from '@/store/useSplitStore';
import { fmt } from '@/utils/calculator';
import { hasShareSheet, shareText } from '@/utils/share';
import { errorMessage } from '@/utils/errors';
import { mediumHaptic } from '@/utils/haptics';
import { fromNames, owesText, toNames, togetherName } from '@/utils/households';
import { useNickname } from '@/utils/nicknames';
import { sameName, useMyName } from '@/utils/sortPeople';
import type { Settlement } from '@/utils/calculator';
import { useMyBalances } from '@/utils/useMyBalances';
import { useItemDebts, type MyDebt } from '@/utils/useMyDebts';

// A nudge can go again this long after the last one.
const NUDGE_GAP_MS = 24 * 60 * 60 * 1000;

/**
 * Where nudging these debts stands: the ones that can be nudged now (on Tab Rat, not nudged in the last 24 hours),
 * and, when none can go yet, what its greyed button says ("Nudge again in 16h"). `now` is fixed when the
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
  const waitHours = ready.length ? 0 : Math.ceil(Math.min(...waits, Infinity) / (60 * 60 * 1000));
  return { ready, wait: waitHours > 0 && Number.isFinite(waitHours) ? `Nudge again in ${waitHours}h` : undefined };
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
export type SettleUpStep = { to: 'list' } | { to: 'settle'; keys: string[] } | { to: 'paid'; paid: SettledPayment; /** The debts being settled, to carry on with the next. */ keys: string[] } | { to: 'squeak'; debts: MyDebt[]; /** Where Undo goes back to; unset, Undo closes the sheet. */ from?: SettleUpStep }
  // A payment someone else recorded to you (from its Activity row); then one just taken off ("I wasn't paid"), with Undo.
  | { to: 'notice'; ids: string[] } | { to: 'takenOff'; item: PaymentNotice; ids: string[] };

/**
 * Home's balance card opened, from the bottom (`BottomSheet`, one of the exceptions to centred pop-ups): a `ListRow`
 * per open debt, as Home's tabs and the Rats tab list theirs — their bubble, who owes who, the tab, the amount and a chevron. Tapping one opens its slide to settle, where its receipt, how to pay
 * them, Nudge and Ask how to pay are. Settling and nudging stay in the sheet, a step with a back chevron to the list: the debt's slide to settle
 * (`SettleDebtStep`; the pencil changes the amount, the back chevron undoes that), then, the sheet the same colour, the
 * rat's hands holding up money over what's still to go and Undo settle (`PaidStep`); or — the nudge sent — yellow too: Squeak!, and when the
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
  const unsent = useRef<MyDebt[] | null>(null);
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
  // Yellow for a nudge sent or a payment notice; the slide to settle, and All settled! after it, in its balance card's
  // pink (you owe) or green (you're owed); the list, and a debt between two others, on the page's colour (settled, green).
  const settleSide = settling ? sideOf(settling) : undefined;
  const background = step.to === 'squeak' || step.to === 'notice' || step.to === 'takenOff' ? C.yellow
    : step.to === 'paid' ? balanceBg(paidSide(step.paid.debt, myName))
    : settleSide && settleSide !== 'between' ? balanceBg(settleSide) : undefined;
  // Opened straight on settling (Home's balance card), the settle step is the sheet: no list to go back to.
  const [openedOnSettle] = useState(initialStep?.to === 'settle');
  // Back to the list only when there's a list to go back to.
  const hasList = all.length > 0 && !openedOnSettle;
  const onBack = stepBack ?? (step.to === 'list' || step.to === 'paid' || step.to === 'notice' || step.to === 'takenOff' || (step.to === 'squeak' && !hasList) || (step.to === 'settle' && (all.length < 2 || openedOnSettle)) ? undefined
    : step.to === 'squeak' ? () => { sendNow(); back(); } : back);
  return (
    <BottomSheet title={step.to === 'list' ? 'Settle up' : undefined} onBack={onBack} background={background} onClose={() => { sendNow(); onClose(); }}>
      {(close) => step.to === 'squeak' ? (
        // As a payment made, but yellow: who got it about what, when the next can go, Undo nudge and Done.
        <DoneStep title="Squeak!" text={squeakText(step.debts, nick)} note="You can nudge again in 24 hours" undoLabel="Undo nudge"
          onDone={() => { sendNow(); if (hasList) back(); else close(); }}
          onUndo={() => { unsent.current = null; if (step.from) setStep(step.from); else close(); }} />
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
              extra={sideOf(settling) !== 'owed' ? undefined : <NudgeButton d={settling} onSqueak={() => squeak([settling], step)} />}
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
 * balance card): Home's Settle up sheet on who owes you — one debt straight on its green card, several a row each to
 * pick from. The nudging is the card's own (`NudgeButton`); there's no nudge screen apart from it.
 */
export function NudgeSheet({ debts, onOpen, onClose }: { debts: MyDebt[]; onOpen?: (d: MyDebt) => void; onClose: () => void }) {
  return <SettleUpOn owedToMe={debts} iOwe={[]} onOpen={onOpen} onClose={onClose} />;
}

/**
 * On the green card, beside View receipt: Nudge. On Tab Rat, it goes on to Squeak! (for 24 hours after a nudge it's
 * a quiet green clock saying when it can go again); a guest's is a text, the share sheet at once over the card (copied where
 * there's no share sheet).
 */
function NudgeButton({ d, onSqueak }: { d: MyDebt; onSqueak: () => void }) {
  const nudging = useNudgeState([d]);
  const { copied, copy } = useCopy();
  if (canRemind(d)) {
    return <Button variant="secondary" size="small" label={nudging.wait ?? 'Nudge'} icon={nudging.wait ? <ClockIcon /> : <BellIcon color={C.text} />}
      disabled={!nudging.ready.length} onTint
      onPress={() => { mediumHaptic(); onSqueak(); }} />;
  }
  // Their real name: they're the one reading it.
  const text = guestNudgeMessage(togetherName(fromNames(d.debt)), fmt(d.debt.amount, d.currency), d.itemName, d.joinCode);
  return <Button variant="secondary" size="small" label="Nudge" icon={<SendIcon color={C.text} size={14} />} copied={copied}
    onPress={() => { mediumHaptic(); if (hasShareSheet()) void shareText(text); else void copy(text); }} />;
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
  // ListRow keeps the page margin itself: out to the sheet's edges, so its rows line up with everything else in it.
  rows: { marginHorizontal: -Spacing.screen },
  rowRight: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  // Under the card's buttons, centred as they are.
});
