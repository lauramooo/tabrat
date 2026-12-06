import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { BellIcon, SendIcon } from '@/components/FigmaIcons';
import { PressBtn } from '@/components/PressBtn';
import { useSendText } from '@/components/ShareCodeModal';
import { Button, Card, CenteredModal, ItemCaption, useShowToast } from '@/components/design';
import { DebtBubbles } from '@/components/design/DebtBubbles';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { canRemind, remindedId, remindedPrefix, sendReminders } from '@/lib/reminders';
import { useSplitStore } from '@/store/useSplitStore';
import { fmt } from '@/utils/calculator';
import { fmtDate } from '@/utils/date';
import { errorMessage } from '@/utils/errors';
import { mediumHaptic } from '@/utils/haptics';
import { joinInviteMessage } from '@/utils/joinCode';
import { useMyName } from '@/utils/sortPeople';
import type { MyDebt } from '@/utils/useMyDebts';

/**
 * Everyone who owes the user: a bell beside each to remind them alone, and a button to remind the
 * rest at once. A bell is muted once used, until tomorrow.
 *
 * A guest — somebody on the trip/home/bill who isn't linked to a Tab Rat account — has nowhere to
 * send a reminder to. Rather than a greyed-out bell with no explanation, their row says so and
 * offers the thing that fixes it: an invite to join, after which they're a rat and remindable.
 */
export function RemindModal({ debts, onClose }: { debts: MyDebt[]; onClose: () => void }) {
  return (
    <CenteredModal visible onClose={onClose} title={<Text style={s.title}>Remind</Text>}>
      {/* Its own component so the chip it shows is the pop-up's, not the page's underneath. */}
      <RemindList debts={debts} />
    </CenteredModal>
  );
}

function RemindList({ debts }: { debts: MyDebt[] }) {
  const myName = useMyName();
  const activity = useSplitStore((st) => st.activity);
  const showToast = useShowToast();
  const { send: sendText, ways } = useSendText();
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const reminded = (d: MyDebt) => (activity ?? []).some((a) => a.id === remindedId(d));
  // Newest first, so the first match is the last time they were reminded.
  const lastReminded = (d: MyDebt) => (activity ?? []).find((a) => a.id.startsWith(remindedPrefix(d)))?.at;
  const inApp = debts.filter(canRemind);
  const waiting = inApp.filter((d) => !reminded(d));

  // Sending the group's own share code: whoever redeems it joins and picks which rat they are
  // (ClaimRatModal), which is what links them to an account and lights their bell up.
  const invite = (d: MyDebt) => {
    if (!d.joinCode) return;
    setError('');
    sendText(joinInviteMessage(d.kind, d.joinCode, d.itemName));
  };

  const send = async (targets: MyDebt[]) => {
    mediumHaptic();
    setSending(true);
    setError('');
    try {
      await sendReminders(targets, myName);
      const names = [...new Set(targets.map((d) => d.debt.from))];
      showToast({ message: names.length === 1 ? `Sent reminder to ${names[0]}` : `Sent reminders to ${names.length} rats`, Icon: BellIcon });
    } catch (e) {
      setError(errorMessage(e, 'Could not send the reminder'));
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <ScrollView style={s.scroll} contentContainerStyle={s.list} showsVerticalScrollIndicator={false}>
        {debts.map((d) => {
          const guest = !canRemind(d);
          const alreadySent = reminded(d);
          const last = lastReminded(d);
          return (
            <View key={d.key} style={s.row}>
              <Card style={s.card}>
                <DebtBubbles from={d.debt.from} to={d.debt.to} people={d.people} />
                <View style={s.text}>
                  <Text style={s.name} numberOfLines={2}>{d.debt.from} owes you</Text>
                  <ItemCaption>{d.itemName}</ItemCaption>
                  {/* Why the bell can't be rung, in place of the bell itself being the only clue —
                      and, when there's a code to send, what the icon beside it does about that. */}
                  {guest && <Text style={s.why} numberOfLines={2}>{d.joinCode ? 'Not on Tab Rat yet — tap to invite' : 'Not on Tab Rat yet'}</Text>}
                  {!!last && <ItemCaption>{`Sent reminder ${fmtDate(new Date(last))}`}</ItemCaption>}
                </View>
                <Text style={s.amount}>{fmt(d.debt.amount, d.currency)}</Text>
              </Card>
              {guest && d.joinCode ? (
                <PressBtn onPress={() => invite(d)} hitSlop={10} activeOpacity={0.6} noShadow
                  accessibilityRole="button" accessibilityLabel={`Invite ${d.debt.from} to Tab Rat`}>
                  <SendIcon color={C.text} size={20} />
                </PressBtn>
              ) : (
                <PressBtn onPress={() => send([d])} disabled={guest || alreadySent || sending} hitSlop={10} activeOpacity={0.6} noShadow
                  accessibilityRole="button" accessibilityLabel={`Remind ${d.debt.from}`} accessibilityState={{ disabled: guest || alreadySent }}>
                  <BellIcon color={guest || alreadySent ? C.textDim : C.text} size={20} />
                </PressBtn>
              )}
            </View>
          );
        })}
      </ScrollView>
      {!!error && <Text style={s.error}>{error}</Text>}
      {/* Where the invite goes when the device has no share sheet of its own (some web browsers). */}
      {!!ways && <View style={s.ways}>{ways}</View>}
      {inApp.length > 0 && (
        <Button variant="primary" size="small" label="Remind all" icon={<BellIcon color={C.text} />}
          disabled={sending || waiting.length === 0} onPress={() => send(waiting)}
          style={{ alignSelf: 'flex-end' }} />
      )}
    </>
  );
}

const s = StyleSheet.create({
  title: { ...Type.h3, color: C.text },
  scroll: { flexGrow: 0, flexShrink: 1, maxHeight: 360 },
  list: { gap: Spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  card: { flex: 1 },
  text: { flex: 1, gap: 2 },
  name: { ...Type.pillLabel, color: C.text },
  amount: { ...Type.cardTitle, color: C.text },
  // Same size as ItemCaption's meta line beside it, but in the body text colour rather than dim —
  // it's the reason the bell is dead, not another piece of metadata to skim past.
  why: { ...Type.caption, color: C.textSub },
  ways: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: Spacing.sm },
  error: { ...Type.note, color: C.error, textAlign: 'center' },
});
