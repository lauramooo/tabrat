import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { BellIcon, CheckCircleIcon, ReopenIcon, SendIcon } from '@/components/FigmaIcons';
import { ActivityLog, type ActivityEntry } from '@/components/ActivityLog';
import { NudgeSheet, SettleSheet, type SheetRow } from '@/components/BillActionSheets';
import { Button } from '@/components/design';
import { SettleReceiptContent, settleReceiptText } from '@/components/design/Receipts';
import { ShareImageModal } from '@/components/design/ShareImageModal';
import { C } from '@/constants/colors';
import { Footer } from '@/constants/spacing';
import { useSplitStore } from '@/store/useSplitStore';
import type { SettlePayment } from '@/types';
import type { Settlement } from '@/utils/calculator';
import { fmt } from '@/utils/calculator';
import { fmtMonthDay } from '@/utils/date';
import { lightHaptic, mediumHaptic } from '@/utils/haptics';
import { sameName } from '@/utils/sortPeople';
import { useMyBalances } from '@/utils/useMyBalances';
import { useMyDebts } from '@/utils/useMyDebts';
import { canUndoPayment } from '@/utils/useSettleUp';

type Props = {
  groupId: string;
  title: string;
  subtitle?: string;
  /** Everyone in the group, in avatar-color order. */
  people: string[];
  myName: string;
  currency?: string;
  settlement: Settlement[];
  /** Every payment recorded (including the ones waiting to be confirmed). */
  payments: SettlePayment[];
  /** Records a payment and hands back its id. */
  onPay: (debt: Settlement, amount: number) => string;
  onRemovePayment: (id: string) => void;
};

/** Settled payments, as the Settled section of the sheet lists them. */
const paidRows = (payments: SettlePayment[], people: string[], myName: string): SheetRow[] =>
  payments.map((p) => ({
    key: p.id, name: p.from, index: Math.max(people.indexOf(p.from), 0),
    sub: `${p.from} paid ${p.to}`, amount: p.amount,
    locked: !canUndoPayment(p, myName),
  }));

/**
 * A group's Balance footer, set exactly as a bill's: Mark settled (each line settles on its own, or all at once,
 * with the settled ones kept under their own heading and a Reopen), Nudge, and Share. Global to the group,
 * whichever rat is looked at.
 */
export function GroupSettleBar({ groupId, title, subtitle, people, myName, currency, settlement, payments, onPay, onRemovePayment }: Props) {
  const [sheet, setSheet] = useState<'nudge' | 'settle' | null>(null);
  const [sharing, setSharing] = useState(false);
  const { owedToMe } = useMyDebts(useMyBalances());
  const nudgeDebts = owedToMe.filter((d) => d.itemId === groupId);
  const history = useMemo(() => [...payments].sort((a, b) => b.date.localeCompare(a.date)), [payments]);
  const canReopen = settlement.length === 0 && history.length > 0;

  const settleRows: SheetRow[] = settlement.map((d) => ({
    key: `${d.from}→${d.to}`, name: d.from, index: Math.max(people.indexOf(d.from), 0), sub: `${d.from} owes ${d.to}`, amount: d.amount,
  }));
  const settledRows = paidRows(history, people, myName);
  const debtOf = (key: string) => settlement.find((d) => `${d.from}→${d.to}` === key);
  // Settling hands back what undoes it, for the Undo chip.
  const settleOne = (key: string, amount: number) => {
    const d = debtOf(key);
    if (!d) return () => {};
    const id = onPay(d, amount);
    return () => onRemovePayment(id);
  };
  // Reopening a line takes its payment back; the undo records it again.
  const reopenOne = (key: string) => {
    const p = history.find((x) => x.id === key);
    if (!p) return () => {};
    onRemovePayment(p.id);
    return () => { onPay({ from: p.from, to: p.to, amount: p.amount }, p.amount); };
  };
  const confirm = (amounts: Record<string, number>, reopen: boolean) => {
    if (reopen) {
      const undone = history.filter((p) => canUndoPayment(p, myName));
      undone.forEach((p) => onRemovePayment(p.id));
      return () => undone.forEach((p) => onPay({ from: p.from, to: p.to, amount: p.amount }, p.amount));
    }
    const ids = settlement.flatMap((d) => ((amounts[`${d.from}→${d.to}`] ?? 0) > 0.005 ? [onPay(d, amounts[`${d.from}→${d.to}`])] : []));
    return () => ids.forEach(onRemovePayment);
  };
  const settleDisabled = canReopen ? !history.some((p) => canUndoPayment(p, myName)) : settlement.length === 0;

  return (
    <>
      <View style={st.footer}>
        <Button variant={canReopen ? 'secondary' : 'primary'} size="big" label={canReopen ? 'Reopen' : 'Mark settled'}
          icon={canReopen ? <ReopenIcon color={C.text} /> : <CheckCircleIcon color={C.text} />} disabled={settleDisabled}
          onPress={() => { mediumHaptic(); setSheet('settle'); }} style={{ flex: 1 }} />
        <Button variant="secondary" size="big" label="" icon={<BellIcon color={C.text} />} disabled={!nudgeDebts.length} onPress={() => { mediumHaptic(); setSheet('nudge'); }} />
        <Button variant="secondary" size="big" label="" icon={<SendIcon color={C.text} />} onPress={() => { lightHaptic(); setSharing(true); }} />
      </View>

      {sheet === 'nudge' && <NudgeSheet debts={nudgeDebts} colorOrder={people} billName={title} onClose={() => setSheet(null)} />}
      {sheet === 'settle' && (
        <SettleSheet reopen={canReopen} rows={settleRows}
          settledRows={settledRows} onReopenRow={reopenOne} onSettleRow={settleOne}
          onConfirm={confirm} onClose={() => setSheet(null)} />
      )}
      {sharing && (
        <ShareImageModal fileName="who-owes-who.png" title="Share balances" onClose={() => setSharing(false)}
          variants={[{
            key: 'settle', label: 'Balances',
            content: <SettleReceiptContent settlements={settlement} payments={history} currency={currency} title={title} subtitle={subtitle} />,
            text: settleReceiptText(settlement, history, currency, title, subtitle),
          }]} />
      )}
    </>
  );
}

/** The group's log, set as a bill's: who settled up with whom, and the nudges sent — newest first. */
export function GroupActivity({ groupId, people, myName, currency, payments }: Pick<Props, 'groupId' | 'people' | 'myName' | 'currency' | 'payments'>) {
  const activity = useSplitStore((s) => s.activity) ?? [];
  const entries: ActivityEntry[] = (() => {
    const isMe = (n: string) => !!myName && sameName(n, myName);
    const colorIdx = (n: string) => Math.max(people.findIndex((p) => sameName(p, n)), 0);
    const subj = (n: string) => ({ t: isMe(n) ? 'You' : n, bold: true });
    const obj = (n: string) => ({ t: isMe(n) ? 'you' : n, bold: true });
    const out: (ActivityEntry & { at: number })[] = payments.map((p) => ({
      key: `pay-${p.id}`, who: { name: p.from, index: colorIdx(p.from) },
      parts: [subj(p.from), { t: ' settled up with ' }, obj(p.to), { t: ` ${fmt(p.amount, currency)}` }],
      date: fmtMonthDay(p.date), at: Date.parse(p.date) || 0,
    }));
    // Nudges are logged when sent, as "reminded:<group>:<from>→<to>:<day>".
    const prefix = `reminded:${groupId}:`;
    for (const a of activity) {
      const m = a.id.startsWith(prefix) ? a.id.slice(prefix.length).match(/^(.*)→(.*):[^:]*$/) : null;
      if (!m) continue;
      const me = myName || m[2];
      out.push({ key: a.id, who: { name: me, index: colorIdx(me) }, parts: [subj(me), { t: ' nudged ' }, obj(m[1])], date: fmtMonthDay(new Date(a.at)), at: a.at });
    }
    return out.sort((x, y) => y.at - x.at).map(({ at: _at, ...e }) => e);
  })();
  return <ActivityLog entries={entries} />;
}

const st = StyleSheet.create({
  footer: { ...Footer, flexDirection: 'row', gap: 10 },
});
