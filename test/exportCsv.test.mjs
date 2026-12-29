// The export everyone can take away: it has to open cleanly and add up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { csvFileName, ledgerCsv } from '@/utils/exportCsv';

const records = [{
  id: 'a', date: '2026-12-02T10:00:00Z', receiptDate: 'Dec 2, 2026', restaurantName: 'Dinner, with "wine"', total: 90, currency: 'USD',
  people: ['Ana', 'Ben'], itemCount: 1, paidByName: 'Ana', expenseCategory: 'Food & Drinks',
  personAmounts: [{ name: 'Ana', amount: 45 }, { name: 'Ben', amount: 45 }],
}];
const payments = [
  { id: 'p1', from: 'Ben', to: 'Ana', amount: 20, date: '2026-12-03T10:00:00Z', method: 'cash' },
  { id: 'p2', from: 'Ben', to: 'Ana', amount: 25, date: '2026-12-04T10:00:00Z', viaLink: true, confirmed: false },
];

test('a group exports one row per expense and per counted payment, with everyone’s share', () => {
  const rows = ledgerCsv(records, payments, 'USD').trim().split('\n');
  assert.equal(rows[0], "Date,Type,Description,Category,Paid by,Paid to,Amount,Currency,Ana's share,Ben's share");
  assert.match(rows[1], /^2026-12-02,Expense,"Dinner, with ""wine""",Food & Drinks,Ana,,90\.00,USD,45\.00,45\.00$/);
  assert.match(rows[2], /^2026-12-03,Paid in cash,Ben → Ana,,Ben,Ana,20\.00,USD,,$/);
  // Said to be paid on the web link but not confirmed: not in the ledger yet.
  assert.equal(rows.length, 3);
});

test('a name that looks like a formula stays text', () => {
  const rows = ledgerCsv([{ ...records[0], restaurantName: '=HYPERLINK("x")' }], [], 'USD').split('\n');
  assert.ok(rows[1].includes(`"'=HYPERLINK(""x"")"`));
});

test('file names are safe', () => {
  assert.equal(csvFileName('Lisbon 2026 / friends!'), 'lisbon-2026-friends.csv');
  assert.equal(csvFileName(''), 'tab-rat.csv');
});
