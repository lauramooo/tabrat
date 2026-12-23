import { useMemo, useState } from 'react';
import { NudgeSheet, SettleFooter, SettleSheet, type SheetRow } from '@/components/BillActionSheets';
import { EveryoneReceiptContent, everyoneReceiptText, PersonReceiptContent, personReceiptText } from '@/components/design/Receipts';
import { ShareImageModal } from '@/components/design/ShareImageModal';
import type { SettlePayment } from '@/types';
import type { LedgerLine, PersonReceipt, Settlement } from '@/utils/calculator';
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
  /** What Share offers: the receipts the Balance section shows — everyone's, or one rat's statement. */
  receipts: {
    kind: 'Trip' | 'Home';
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
    sub: `${p.from} paid ${p.to}`, amount: p.amount,
    locked: !canUndoPayment(p, myName),
  }));

/** The lines the Mark settled sheet lists, and what each line's own Settle / Reopen does. */
function useGroupPaymentRows({ people, myName, settlement, payments, onPay, onRemovePayment }: Props) {
  const history = useMemo(() => [...payments].sort((a, b) => b.date.localeCompare(a.date)), [payments]);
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
  return { history, settleRows, settledRows, settleOne, reopenOne };
}

/**
 * A group's Balance footer, set exactly as a bill's (`SettleFooter`): settle (each line settles on its own, or all at
 * once, with the settled ones kept under their own heading and a Reopen), nudge, share and save. Global to the group,
 * whichever rat is looked at. Share asks which receipt to send, by the same bubbles as the Balance section.
 */
export function GroupSettleBar(props: Props) {
  const { groupId, title, subtitle, people, myName, currency, settlement, onPay, onRemovePayment, receipts } = props;
  const [sheet, setSheet] = useState<'nudge' | 'settle' | null>(null);
  const [sharing, setSharing] = useState(false);
  const { owedToMe } = useMyDebts(useMyBalances());
  const nudgeDebts = owedToMe.filter((d) => d.itemId === groupId);
  const { history, settleRows, settledRows, settleOne, reopenOne } = useGroupPaymentRows(props);
  const canReopen = settlement.length === 0 && history.length > 0;
  // The rats with a receipt to send.
  const shareable = receipts.people.filter((p) => receipts.byPerson[p]);
  const confirm = (amounts: Record<string, number>, reopen: boolean) => {
    if (reopen) {
      const undone = history.filter((p) => canUndoPayment(p, myName));
      undone.forEach((p) => onRemovePayment(p.id));
      return () => undone.forEach((p) => onPay({ from: p.from, to: p.to, amount: p.amount }, p.amount));
    }
    const ids = settlement.flatMap((d) => ((amounts[`${d.from}→${d.to}`] ?? 0) > 0.005 ? [onPay(d, amounts[`${d.from}→${d.to}`])] : []));
    return () => ids.forEach(onRemovePayment);
  };

  return (
    <>
      <SettleFooter owing={settlement.length} settled={history.length} onSettle={() => setSheet('settle')}
        nudgeDisabled={!nudgeDebts.length} onNudge={() => setSheet('nudge')} onShare={() => setSharing(true)} />

      {sheet === 'nudge' && <NudgeSheet debts={nudgeDebts} colorOrder={people} billName={title} onClose={() => setSheet(null)} />}
      {sheet === 'settle' && (
        <SettleSheet reopen={canReopen} rows={settleRows}
          settledRows={settledRows} onReopenRow={reopenOne} onSettleRow={settleOne}
          onConfirm={confirm} onClose={() => setSheet(null)} />
      )}
      {sharing && (
        <ShareImageModal title="Share receipt" onClose={() => setSharing(false)}
          fileName={(key) => (key ? `${key}-receipt.png` : 'rats-summary.png')}
          rats={{ names: shareable.map((p) => ({ id: p, name: p, index: receipts.people.indexOf(p) })), myName }}
          variants={[
            {
              key: '', label: 'All',
              content: <EveryoneReceiptContent kind={receipts.kind} photoUri={receipts.photoUri} people={receipts.people} receipts={receipts.byPerson} settlements={settlement} currency={currency} title={title} subtitle={subtitle} />,
              text: everyoneReceiptText(receipts.people, receipts.byPerson, settlement, currency, title, subtitle),
            },
            ...shareable.map((p) => ({
              key: p, label: p,
              content: <PersonReceiptContent person={p} index={receipts.people.indexOf(p)} people={receipts.people} receipt={receipts.byPerson[p]} ledger={receipts.ledgerOf(p)} currency={currency} title={title} subtitle={subtitle} />,
              text: personReceiptText(p, receipts.byPerson[p], receipts.ledgerOf(p), currency, title, subtitle),
            })),
          ]} />
      )}
    </>
  );
}
