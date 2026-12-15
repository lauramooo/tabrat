import type { Payer, PaymentStatus } from '@/types';

const cents = (n: number) => Math.round(n * 100) / 100;

/**
 * Who paid the bill and how much each put in, always adding up to the bill's CURRENT total: a single payer
 * covers all of it, and several payers keep their proportions when an edit moves the total (so a stale amount
 * saved before the items changed can never leave the bill short or over).
 */
export function effectivePayers(payers: Payer[], paidBy: string | null | undefined, total: number): Payer[] {
  if (payers.length > 1) {
    const sum = payers.reduce((s, p) => s + p.amount, 0);
    if (Math.abs(sum - total) < 0.005) return payers;
    if (sum > 0) return payers.map((p) => ({ ...p, amount: cents((p.amount * total) / sum) }));
    return payers.map((p) => ({ ...p, amount: cents(total / payers.length) }));
  }
  const id = payers[0]?.personId ?? paidBy;
  return id ? [{ personId: id, amount: cents(total) }] : [];
}

/** What a person has handed over so far on a bill: a rat marked settled with no amount paid in full. */
export function paidSoFar(status: PaymentStatus | undefined, share: number): number {
  if (!status) return 0;
  return status.paid ? (status.amountPaid || share) : status.amountPaid;
}

/** What they still owe, measured against what they owe NOW — not what they owed when they were marked paid. */
export const stillOwed = (status: PaymentStatus | undefined, share: number): number =>
  Math.max(cents(share - paidSoFar(status, share)), 0);

export const isSettled = (status: PaymentStatus | undefined, share: number): boolean =>
  !!status && (status.paid || status.amountPaid > 0) && stillOwed(status, share) < 0.005;
