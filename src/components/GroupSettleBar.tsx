import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { SettleFooter, SettleSheet, type SheetRow } from '@/components/BillActionSheets';
import { NudgeSheet, SettleUpSheet } from '@/components/BalanceDetailsModal';
import { EveryoneReceiptContent, everyoneReceiptText, PersonReceiptContent, personReceiptText } from '@/components/design/Receipts';
import { ShareImageModal } from '@/components/design/ShareImageModal';
import type { GroupKind, GroupRatId, PaymentMethod, SettlePayment } from '@/types';
import type { LedgerLine, PersonReceipt, Settlement } from '@/utils/calculator';
import { owesText, togetherName } from '@/utils/households';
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
  /** Records a payment (made in `method`, when not through a pay app) and hands back its id. */
  onPay: (debt: Settlement, amount: number, method?: PaymentMethod) => string;
  onRemovePayment: (id: string) => void;
  /** What Share offers: the receipts the Balance section shows — everyone's, or one rat's statement. */
  receipts: {
    kind: 'Trip' | 'Home';
    /** What the group is (its receipt's picture). */
    groupKind: GroupKind;
    /** A couple's picture. */
    rat?: GroupRatId;
    photoUri?: string | null;
    /** Everyone shown in the Balance section, in avatar-color order. */
    people: string[];
    byPerson: Record<string, PersonReceipt>;
    ledgerOf: (person: string) => LedgerLine[];
  };
};

/** Settled payments, as the Settled section of the sheet lists them. */
const paidRows = (payments: SettlePayment[], people: string[], myName: string): SheetRow[] =>
  payments.map((p) => ({
    key: p.id, name: p.from, index: Math.max(people.indexOf(p.from), 0),
    sub: p.method === 'forgiven' ? `${p.to} let ${p.from} off` : `${p.from} paid ${p.to}${p.method === 'cash' ? ' in cash' : p.method === 'other' ? ' outside the app' : ''}`, amount: p.amount,
    locked: !canUndoPayment(p, myName),
  }));

/** The lines the Mark settled sheet lists, and what each line's own Settle / Reopen does. Also a group's receipt peek's Settle (`GroupPeek`). */
export function useGroupPaymentRows({ people, myName, settlement, payments, onPay, onRemovePayment }: Pick<Props, 'people' | 'myName' | 'settlement' | 'payments' | 'onPay' | 'onRemovePayment'>) {
  const history = useMemo(() => [...payments].sort((a, b) => b.date.localeCompare(a.date)), [payments]);
  const settleRows: SheetRow[] = settlement.map((d) => ({
    key: `${d.from}→${d.to}`, name: d.from, index: Math.max(people.indexOf(d.from), 0), sub: owesText(d), amount: d.amount,
  }));
  const settledRows = paidRows(history, people, myName);
  const debtOf = (key: string) => settlement.find((d) => `${d.from}→${d.to}` === key);
  // Settling hands back what undoes it, for the Undo chip.
  const settleOne = (key: string, amount: number, method?: PaymentMethod) => {
    const d = debtOf(key);
    if (!d) return () => {};
    const id = onPay(d, amount, method);
    return () => onRemovePayment(id);
  };
  // Reopening a line takes its payment back; the undo records it again.
  const reopenOne = (key: string) => {
    const p = history.find((x) => x.id === key);
    if (!p) return () => {};
    onRemovePayment(p.id);
    return () => { onPay({ from: p.from, to: p.to, amount: p.amount }, p.amount, p.method); };
  };
  return { history, settleRows, settledRows, settleOne, reopenOne };
}

/**
 * A group's Balance footer, set exactly as a bill's (`SettleFooter`): Save / Done, and More options — nudge, settle
 * (each line settles on its own, or all at once), reopen and share. Global to the group,
 * whichever rat is looked at. Share asks which receipt to send, by the same bubbles as the Balance section.
 */
export function GroupSettleBar(props: Props) {
  const { groupId, title, subtitle, myName, currency, settlement, onPay, onRemovePayment, receipts } = props;
  const router = useRouter();
  const [sheet, setSheet] = useState<'nudge' | 'settle' | 'reopen' | null>(null);
  const [sharing, setSharing] = useState(false);
  const { owedToMe } = useMyDebts(useMyBalances());
  const nudgeDebts = owedToMe.filter((d) => d.itemId === groupId);
  const { history, settleRows, settledRows, settleOne, reopenOne } = useGroupPaymentRows(props);
  // Save while the payments or what's owed have changed since Balance was opened, else Done.
  const print = JSON.stringify([props.payments.map((p) => [p.id, p.amount]), settlement]);
  const [savedPrint, setSavedPrint] = useState(print);
  // The rats with a receipt to send.
  const shareable = receipts.people.filter((p) => receipts.byPerson[p]);
  const confirm = (amounts: Record<string, number>, reopen: boolean, method?: PaymentMethod) => {
    if (reopen) {
      const undone = history.filter((p) => canUndoPayment(p, myName));
      undone.forEach((p) => onRemovePayment(p.id));
      return () => undone.forEach((p) => onPay({ from: p.from, to: p.to, amount: p.amount }, p.amount, p.method));
    }
    const ids = settlement.flatMap((d) => ((amounts[`${d.from}→${d.to}`] ?? 0) > 0.005 ? [onPay(d, amounts[`${d.from}→${d.to}`], method)] : []));
    return () => ids.forEach(onRemovePayment);
  };

  return (
    <>
      <SettleFooter owing={settlement.length} settled={history.length} onSettle={(reopen) => setSheet(reopen ? 'reopen' : 'settle')}
        canNudge={nudgeDebts.length > 0} onNudge={() => setSheet('nudge')} onShare={() => setSharing(true)}
        changed={print !== savedPrint} onSaved={() => setSavedPrint(print)}
        // Done leaves the group: Balance sits on top of Expenses, so that's two pages back.
        onDone={() => router.dismiss(2)} />

      {sheet === 'nudge' && <NudgeSheet debts={nudgeDebts} onClose={() => setSheet(null)} />}
      {/* Settle is Home's Settle up sheet on this group (a home's on the month in view); Reopen takes payments back. */}
      {sheet === 'settle' && <SettleUpSheet itemId={groupId} settlement={receipts.kind === 'Home' ? settlement : undefined} onClose={() => setSheet(null)} />}
      {sheet === 'reopen' && (
        <SettleSheet withMethod reopen rows={settleRows}
          settledRows={settledRows} onReopenRow={reopenOne} onSettleRow={settleOne}
          onConfirm={confirm} onClose={() => setSheet(null)} />
      )}
      {sharing && (
        <ShareImageModal title="Share receipt" onClose={() => setSharing(false)}
          fileName={(key) => (key ? `${key}-receipt.png` : 'rats-summary.png')}
          rats={{ names: shareable.map((p) => ({ id: p, name: p, index: receipts.people.indexOf(p), household: receipts.byPerson[p].members?.map((n) => ({ name: n, index: receipts.people.indexOf(n) })) })), myName }}
          variants={[
            {
              key: '', label: 'All',
              content: <EveryoneReceiptContent kind={receipts.groupKind} rat={receipts.rat} photoUri={receipts.photoUri} people={receipts.people} receipts={receipts.byPerson} settlements={settlement} currency={currency} title={title} subtitle={subtitle} />,
              text: everyoneReceiptText(receipts.people, receipts.byPerson, settlement, currency, title, subtitle),
            },
            ...shareable.map((p) => ({
              key: p, label: togetherName(receipts.byPerson[p].members ?? [p]),
              content: <PersonReceiptContent person={p} index={receipts.people.indexOf(p)} people={receipts.people} receipt={receipts.byPerson[p]} ledger={receipts.ledgerOf(p)} currency={currency} title={title} subtitle={subtitle} />,
              text: personReceiptText(p, receipts.byPerson[p], receipts.ledgerOf(p), currency, title, subtitle),
            })),
          ]} />
      )}
    </>
  );
}
