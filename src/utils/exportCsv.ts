import { Platform, Share } from 'react-native';
import type { SettlePayment, SplitRecord } from '@/types';
import { expenseISODate } from '@/utils/date';

/**
 * Your ledger is yours: every trip, home, bill — or all of it — as a spreadsheet anyone can open, free. One row
 * per expense (with each person's share in a column of their own, so the sums can be checked) and one per
 * settle-up payment. Real names only: a nickname is how you see someone, never written into an export.
 */

const cell = (v: string | number | undefined | null) => {
  if (v === undefined || v === null) return '';
  const s = typeof v === 'number' ? (Math.round(v * 100) / 100).toFixed(2) : String(v);
  // A leading = + - @ would run as a formula in a spreadsheet: keep it text.
  const safe = /^[=+\-@]/.test(s) && typeof v !== 'number' ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
const line = (cells: (string | number | undefined | null)[]) => cells.map(cell).join(',');

const payerOf = (r: SplitRecord) => {
  const names = (r.payers ?? []).map((p) => r.fullPeople?.find((fp) => fp.id === p.personId)?.name).filter(Boolean);
  return names.length > 1 ? names.join(' & ') : r.paidByName ?? names[0] ?? '';
};

const methodWord = (p: SettlePayment) =>
  p.method === 'forgiven' ? 'Let go' : p.method === 'cash' ? 'Paid in cash' : p.method === 'other' ? 'Settled outside the app' : 'Settled';

/** A trip's, home's or bill's expenses and payments, oldest first. */
export function ledgerCsv(records: SplitRecord[], payments: SettlePayment[], currency: string): string {
  const people = [...new Set(records.flatMap((r) => r.people).concat(payments.flatMap((p) => [p.from, p.to])))];
  const header = ['Date', 'Type', 'Description', 'Category', 'Paid by', 'Paid to', 'Amount', 'Currency', ...people.map((p) => `${p}'s share`)];
  const rows = [
    ...records.map((r) => ({
      date: expenseISODate(r), at: r.date,
      cells: [expenseISODate(r), 'Expense', r.restaurantName || 'Expense', r.expenseCategory, payerOf(r), '', r.total, r.currency ?? currency,
        ...people.map((p) => r.personAmounts?.find((a) => a.name === p)?.amount)],
    })),
    ...payments.filter((p) => !p.viaLink || p.confirmed !== false).map((p) => ({
      date: expenseISODate({ date: p.date }), at: p.date,
      cells: [expenseISODate({ date: p.date }), methodWord(p), `${p.from} → ${p.to}`, '', p.from, p.to, p.amount, currency, ...people.map(() => '')],
    })),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.at.localeCompare(b.at));
  return [line(header), ...rows.map((r) => line(r.cells))].join('\n') + '\n';
}

/** Everything on this phone: every expense of every trip, home and bill, with where it belongs. */
export function everythingCsv(records: SplitRecord[], groupName: (r: SplitRecord) => string): string {
  const header = ['Date', 'Where', 'Description', 'Category', 'Paid by', 'Total', 'Currency', 'Split between'];
  const rows = [...records]
    .sort((a, b) => expenseISODate(a).localeCompare(expenseISODate(b)))
    .map((r) => line([
      expenseISODate(r), groupName(r), r.restaurantName || 'Expense', r.expenseCategory, payerOf(r), r.total, r.currency ?? '',
      (r.personAmounts ?? []).map((a) => `${a.name} ${(Math.round(a.amount * 100) / 100).toFixed(2)}`).join('; '),
    ]));
  return [line(header), ...rows].join('\n') + '\n';
}

/** A safe file name from a trip/home/bill's name. */
export const csvFileName = (name: string) => `${(name || 'tab-rat').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'tab-rat'}.csv`;

/** Hands the spreadsheet to the share sheet as a file (downloads it on web); falls back to sharing it as text. */
export async function shareCsv(fileName: string, csv: string) {
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }
  try {
    // Native-only module, required lazily so web never loads it (as receiptImage.ts does).
    const { File, Paths } = require('expo-file-system') as typeof import('expo-file-system');
    const file = new File(Paths.cache, fileName);
    if (file.exists) file.delete();
    file.create();
    file.write(csv);
    // iOS shares the file; Android's share sheet takes text, not a file URL, so it gets the rows themselves.
    if (Platform.OS === 'ios') await Share.share({ url: file.uri });
    else await Share.share({ message: csv, title: fileName });
  } catch {
    await Share.share({ message: csv, title: fileName });
  }
}
