import type { Revision, SplitRecord } from '@/types';
import { fmt, type Settlement } from '@/utils/calculator';

/** How many changes an expense keeps in its history; the oldest go first. */
export const REVISION_LIMIT = 20;

const cents = (n: number) => Math.round(n * 100) / 100;
const shareOf = (r: Pick<SplitRecord, 'personAmounts'>, name: string) => r.personAmounts?.find((p) => p.name === name)?.amount ?? 0;

/**
 * What changed between two versions of an expense, in plain words, for its history:
 * "Total $84.00 → $92.00", "Ben's share $10.00 → $12.00", "Added Cal", "Paid by Ana → Ben".
 * Nothing that only matters to this phone (the local photo) counts.
 */
export function describeChanges(before: SplitRecord, after: SplitRecord): string[] {
  const out: string[] = [];
  const cur = after.currency ?? before.currency;
  const name = (r: SplitRecord) => r.restaurantName || 'Expense';
  if (name(before) !== name(after)) out.push(`Name "${name(before)}" → "${name(after)}"`);
  if (Math.abs(before.total - after.total) > 0.005) out.push(`Total ${fmt(before.total, before.currency)} → ${fmt(after.total, cur)}`);
  else if ((before.currency ?? '') !== (after.currency ?? '') && before.currency && after.currency) out.push(`Currency ${before.currency} → ${after.currency}`);
  if ((before.receiptDate ?? '') !== (after.receiptDate ?? '') || (before.receiptEndDate ?? '') !== (after.receiptEndDate ?? '')) {
    const span = (r: SplitRecord) => [r.receiptDate, r.receiptEndDate].filter(Boolean).join(' – ') || 'no date';
    out.push(`Date ${span(before)} → ${span(after)}`);
  }
  if ((before.expenseCategory ?? '') !== (after.expenseCategory ?? '')) out.push(`Category ${before.expenseCategory ?? 'none'} → ${after.expenseCategory ?? 'none'}`);
  if ((before.paidByName ?? '') !== (after.paidByName ?? '')) out.push(`Paid by ${before.paidByName ?? 'nobody'} → ${after.paidByName ?? 'nobody'}`);
  const added = after.people.filter((p) => !before.people.includes(p));
  const removed = before.people.filter((p) => !after.people.includes(p));
  if (added.length) out.push(`Added ${added.join(', ')}`);
  if (removed.length) out.push(`Took off ${removed.join(', ')}`);
  // A share that moved for someone on both versions — the line that answers "why did mine change?".
  for (const p of after.people) {
    if (!before.people.includes(p)) continue;
    const a = shareOf(before, p), b = shareOf(after, p);
    if (Math.abs(a - b) > 0.005) out.push(`${p}'s share ${fmt(a, before.currency)} → ${fmt(b, cur)}`);
  }
  return out;
}

/** The expense with one more change in its history (or as it was, when nothing changed). */
export function withRevision<R extends SplitRecord>(record: R, changes: string[], by: string, at = new Date().toISOString()): R {
  if (changes.length === 0) return record;
  const next: Revision = { at, by: by || 'Someone', changes };
  return { ...record, revisions: [...(record.revisions ?? []), next].slice(-REVISION_LIMIT) };
}

/** Where each person stands overall in a settlement: + owes, − is owed. */
function nets(settlement: Settlement[]) {
  const net: Record<string, number> = {};
  for (const { from, to, amount } of settlement) {
    net[from] = (net[from] ?? 0) + amount;
    net[to] = (net[to] ?? 0) - amount;
  }
  return net;
}

/** Someone who had settled up and would stop being square: what they'd owe (+) or be owed (−) after. */
export interface Reopened { name: string; amount: number }

/**
 * Who an edit would quietly un-settle: people who were all square, had paid or been paid at least once (so
 * "square" means settled, not just never involved), and wouldn't be square any more. The edit form warns
 * before saving so a settled balance never changes without anyone noticing.
 */
export function reopenedBalances(before: Settlement[], after: Settlement[], payments: { from: string; to: string }[]): Reopened[] {
  const was = nets(before), now = nets(after);
  const paidSomething = new Set(payments.flatMap((p) => [p.from, p.to]));
  const out: Reopened[] = [];
  for (const name of new Set([...Object.keys(was), ...Object.keys(now), ...paidSomething])) {
    if (!paidSomething.has(name)) continue;
    if (Math.abs(was[name] ?? 0) > 0.005) continue;
    const after = cents(now[name] ?? 0);
    if (Math.abs(after) > 0.005) out.push({ name, amount: after });
  }
  return out;
}
