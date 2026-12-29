import type { SheetRow } from '@/components/BillActionSheets';
import { useBillSplits, useRatColor } from '@/components/BillShareModal';
import { useSplitStore } from '@/store/useSplitStore';
import { effectivePayers, isSettled, paidSoFar, stillOwed } from '@/utils/billPayments';
import { chargesTotal, fmt } from '@/utils/calculator';
import { fmtDate } from '@/utils/date';
import { lightHaptic, mediumHaptic } from '@/utils/haptics';
import { useMyDebts } from '@/utils/useMyDebts';
import { useMyBalances } from '@/utils/useMyBalances';

/**
 * The open bill's money, as its Split tab (summary.tsx) shows it and as the peek a bill opens with from a list
 * (`BillPeek`) shows it: everyone's split, who still owes, the settle sheet's lines, and each rat's receipt props.
 * One place, so the peek and the page can't disagree about what anyone owes.
 */
export function useBillFigures() {
  const { items, people, tax, tip, extraCharges, restaurantName, receiptDate, paidBy, savedSplitId, history, setPersonPaid } = useSplitStore();
  const total = items.reduce((s, i) => s + i.price, 0) + tax + tip + chargesTotal(extraCharges);
  // Everyone who paid: `payers` when several did (or one was picked from the list), else the single paidBy.
  const payersStored = useSplitStore((s) => s.payers);
  // Always adds up to the bill as it stands now (see effectivePayers), never to what it was when someone was picked.
  const payersState = effectivePayers(payersStored, paidBy, total);
  const payerIds = payersState.map((p) => p.personId);
  const paymentStatuses = (savedSplitId ? history.find((r) => r.id === savedSplitId)?.paymentStatuses : undefined) ?? [];
  const statusOf = (personId: string) => paymentStatuses.find((ps) => ps.personId === personId);
  const paidIn = (id: string) => payersState.find((p) => p.personId === id)?.amount ?? 0;
  // Until something has been put against someone's name there is no split to show.
  const anyAssigned = items.some((i) => i.assignedTo.length > 0);

  const { splits } = useBillSplits();
  const colorOf = useRatColor();
  type Split = (typeof splits)[number];
  // What each rat owes on this bill: their share less what they put in as a payer. Measured against the
  // bill as it stands now, so editing an item (or who paid) after someone settled can't leave them "settled" short.
  const debtOf = (sp: Split) => Math.max(Math.round((sp.total - paidIn(sp.person.id)) * 100) / 100, 0);
  const remainingOf = (sp: Split) => stillOwed(statusOf(sp.person.id), debtOf(sp));
  const isPersonPaid = (sp: Split) => debtOf(sp) > 0.005 && isSettled(statusOf(sp.person.id), debtOf(sp));
  const owing = splits.filter((sp) => remainingOf(sp) > 0.005);
  const settled = splits.filter(isPersonPaid);

  // Settling: what's typed is added to what they'd already handed over; the full debt marks them settled.
  // Hands back what puts each one back as it was, for the Undo chip.
  const settleFrom = (amounts: Record<string, number>, from: Split[] = owing) => {
    mediumHaptic();
    const who = from.filter((sp) => (amounts[sp.person.id] ?? 0) > 0.005);
    const before = who.map((sp) => ({ id: sp.person.id, paid: statusOf(sp.person.id)?.amountPaid ?? 0, was: statusOf(sp.person.id)?.paid ?? false, sofar: paidSoFar(statusOf(sp.person.id), debtOf(sp)) }));
    who.forEach((sp, i) => {
      const now = Math.min(Math.round((before[i].sofar + amounts[sp.person.id]) * 100) / 100, debtOf(sp));
      setPersonPaid(savedSplitId!, sp.person.id, now >= debtOf(sp) - 0.005, now);
    });
    return () => before.forEach((b) => setPersonPaid(savedSplitId!, b.id, b.was, b.paid));
  };
  // One line's own Settle in the sheet: that rat is counted as paid at once; hands back its undo.
  const settleOne = (id: string, amount: number) => {
    const sp = splits.find((x) => x.person.id === id);
    if (!sp) return () => {};
    return settleFrom({ [id]: amount }, [sp]);
  };
  // One line's own Reopen in the sheet: that rat goes back to owing at once; hands back its undo.
  const reopenOne = (id: string) => {
    const was = statusOf(id);
    lightHaptic();
    setPersonPaid(savedSplitId!, id, false, 0);
    return () => setPersonPaid(savedSplitId!, id, was?.paid ?? false, was?.amountPaid ?? 0);
  };
  // The sheet's Reopen: everyone who'd settled goes back to owing.
  const reopenAll = () => {
    lightHaptic();
    const before = settled.map((sp) => ({ id: sp.person.id, was: statusOf(sp.person.id) }));
    settled.forEach((sp) => setPersonPaid(savedSplitId!, sp.person.id, false, 0));
    return () => before.forEach((b) => setPersonPaid(savedSplitId!, b.id, b.was?.paid ?? false, b.was?.amountPaid ?? 0));
  };
  // The settle sheet's bottom button.
  const confirmSettle = (amounts: Record<string, number>, reopen: boolean) => (reopen ? reopenAll() : settleFrom(amounts));

  // Nudge: everyone on this bill who owes the user.
  const { owedToMe } = useMyDebts(useMyBalances());
  const nudgeDebts = savedSplitId ? owedToMe.filter((d) => d.itemId === savedSplitId) : [];

  const nameOf = (id: string) => people.find((p) => p.id === id)?.name ?? '';
  const colorOrder = people.map((p) => p.name);
  // What the all-rats receipt's tag says is still owed to whoever paid.
  const owedToPayer = owing.reduce((sum, sp) => sum + remainingOf(sp), 0);
  const allSettledAmount = splits.reduce((sum, sp) => (isPersonPaid(sp) ? sum + paidSoFar(statusOf(sp.person.id), debtOf(sp)) : sum), 0);
  const allTagText = (() => {
    if (!payerIds.length) return 'No one down as paying';
    const names = payerIds.map(nameOf).join(' & ');
    if (owing.length === 0 && allSettledAmount > 0.005) return `${names} paid · all settled`;
    return `${names} paid${owedToPayer > 0.005 ? ` · ${fmt(owedToPayer)} still owed` : ''}`;
  })();

  // What the Mark settled / Reopen sheet lists: who is counted as paid, or put back to owing, and how much.
  const payersOf = (id: string) => payerIds.filter((p) => p !== id).map(nameOf).join(' & ') || 'the payer';
  const settleRows: SheetRow[] = owing.map((sp) => ({
    key: sp.person.id, name: sp.person.name, index: colorOf(sp.person.id),
    sub: `${sp.person.name} owes ${payersOf(sp.person.id)}`, amount: remainingOf(sp),
  }));
  const reopenRows: SheetRow[] = settled.map((sp) => ({
    key: sp.person.id, name: sp.person.name, index: colorOf(sp.person.id),
    sub: `${sp.person.name} paid ${payersOf(sp.person.id)}`, amount: paidSoFar(statusOf(sp.person.id), debtOf(sp)),
  }));

  // A rat's receipt and the balance card under it are drawn from the same figures — the one on the page, the
  // peek's, and each one the share pop-up offers.
  const personPropsOf = (sp: Split) => {
    const others = owing.filter((o) => o.person.id !== sp.person.id);
    return {
      split: sp,
      index: colorOf(sp.person.id),
      restaurantName: restaurantName || undefined,
      date: receiptDate ? fmtDate(receiptDate) || receiptDate : undefined,
      payers: payerIds.filter((id) => nameOf(id)).map((id) => ({ name: nameOf(id), amount: paidIn(id) })),
      billTotal: total,
      owedFromRats: others.length,
      paidOn: (payerIds.includes(sp.person.id)
        ? paymentStatuses.filter((ps) => ps.paid && ps.paidAt).map((ps) => ps.paidAt!).sort().pop()
        : paymentStatuses.find((ps) => ps.personId === sp.person.id)?.paidAt),
      settled: isPersonPaid(sp),
      owedNow: others.reduce((sum, o) => sum + remainingOf(o), 0),
      paidSoFar: paidSoFar(statusOf(sp.person.id), debtOf(sp)),
      bubbles: { names: others.map((o) => o.person.name), colorOrder },
      settledAmount: splits.reduce((sum, o) => (o.person.id !== sp.person.id && isPersonPaid(o) ? sum + paidSoFar(statusOf(o.person.id), debtOf(o)) : sum), 0),
    };
  };

  return {
    total, splits, colorOf, payerIds, anyAssigned, owing, settled, isPersonPaid, nameOf, colorOrder,
    owedToPayer, allSettledAmount, allTagText, settleRows, reopenRows, settleOne, reopenOne, confirmSettle,
    nudgeDebts, personPropsOf,
  };
}
