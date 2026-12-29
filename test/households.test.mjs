// Rats who share money: they settle up as one, and everyone's own share stays theirs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { calculateTripSettlement, personLedger, personReceipt } from '@/utils/calculator';
import { betweenHouseholds, keepHouseholds, owesText } from '@/utils/households';
import { myBalance, settleUp } from '@/utils/useSettleUp';

const cents = (n) => Math.round(n * 100) / 100;
const households = [['Mia', 'Tom']];
// Mia's share is 300 and she paid nothing; Tom's is 250 and he paid 400. Ana paid the other 300.
const records = [
  { id: 'a', date: '2026-07-01', restaurantName: 'Hotel', total: 400, paidByName: 'Tom', personAmounts: [{ name: 'Mia', amount: 150 }, { name: 'Tom', amount: 150 }, { name: 'Ana', amount: 100 }] },
  { id: 'b', date: '2026-07-02', restaurantName: 'Dinner', total: 300, paidByName: 'Ana', personAmounts: [{ name: 'Mia', amount: 150 }, { name: 'Tom', amount: 100 }, { name: 'Ana', amount: 50 }] },
];

test('a household owes its shares less what any of them paid, in one debt', () => {
  const [d, ...rest] = settleUp(records, [], households);
  assert.equal(rest.length, 0);
  assert.equal(cents(d.amount), 150);
  assert.deepEqual([d.from, d.to, d.fromAll, d.toAll], ['Mia', 'Ana', ['Mia', 'Tom'], undefined]);
});

test('it goes by you when you are in it', () => {
  const [d] = settleUp(records, [], households, 'tom');
  assert.deepEqual([d.from, d.fromAll], ['Tom', ['Tom', 'Mia']]);
  assert.equal(owesText(d, { me: 'Tom' }), 'You & Mia owe Ana');
  assert.equal(owesText(d), 'Tom & Mia owe Ana');
});

test('either of them paying clears it for both, whoever is looking', () => {
  for (const from of ['Mia', 'Tom']) for (const me of ['Mia', 'Tom', 'Ana', null]) {
    assert.deepEqual(settleUp(records, [{ from, to: 'Ana', amount: 150 }], households, me), []);
  }
});

test('paying either of them back clears it too', () => {
  const owed = [{ paidByName: 'Tom', personAmounts: [{ name: 'Ana', amount: 40 }] }];
  assert.deepEqual(settleUp(owed, [{ from: 'Ana', to: 'Mia', amount: 40 }], households), []);
});

test('nobody in a household owes anyone else in it', () => {
  assert.deepEqual(calculateTripSettlement([{ paidByName: 'Tom', personAmounts: [{ name: 'Mia', amount: 80 }] }], { households }), []);
  assert.deepEqual(settleUp([], [{ from: 'Mia', to: 'Tom', amount: 20 }], households), []);
});

test('without households nothing changes', () => {
  assert.deepEqual(settleUp(records, []), settleUp(records, [], []));
  assert.ok(settleUp(records, []).every((d) => !d.fromAll && !d.toAll));
});

test('the one statement and receipt add up to the debt, with each part kept', () => {
  const pays = [{ from: 'Tom', to: 'Ana', amount: 50, date: '2026-07-03' }, { from: 'Mia', to: 'Tom', amount: 10, date: '2026-07-03' }];
  const settlement = settleUp(records, pays, households);
  const ledger = personLedger(records, pays, 'Mia', ['Mia', 'Tom']);
  assert.equal(cents(ledger.reduce((sum, l) => sum + l.amount, 0)), 100);
  assert.equal(cents(settlement[0].amount), 100);
  assert.equal(ledger.filter((l) => l.payment).length, 1);
  assert.deepEqual(ledger[1].parts, [{ name: 'Mia', amount: 150 }, { name: 'Tom', amount: 100 }]);
  const receipt = personReceipt(records, pays, settlement, 'Mia', ['Mia', 'Tom']);
  assert.deepEqual([receipt.shareTotal, receipt.paidTotal, cents(receipt.balance), receipt.toSend.length], [550, 400, -100, 1]);
});

test('payments read as between households, and a rat leaving takes theirs apart', () => {
  assert.deepEqual(betweenHouseholds([{ from: 'Tom', to: 'Ana' }], households), [{ from: 'Mia', to: 'Ana' }]);
  assert.equal(keepHouseholds(households, ['Mia', 'Ana']), undefined);
  assert.deepEqual(keepHouseholds([['Mia', 'Tom', 'Bo']], ['Mia', 'Bo', 'Ana']), [['Mia', 'Bo']]);
});

test('the view-only page settles a household the same way', () => {
  const html = fs.readFileSync(new URL('../docs/view.html', import.meta.url), 'utf8');
  const from = html.indexOf('  function entriesOf('), to = html.indexOf('  // ── page ──');
  const page = vm.createContext({ data: { households } });
  vm.runInContext(html.slice(from, to), page);
  const rows = records.map((r) => ({ ...r, paid_by_name: r.paidByName, person_amounts: r.personAmounts }));
  const plain = (x) => JSON.parse(JSON.stringify(x));
  assert.deepEqual(plain(page.settle(rows, [])), settleUp(records, [], households).map(({ from: f, to: t, amount }) => ({ from: f, to: t, amount })));
  assert.equal(page.together('Tom'), 'Mia & Tom');
});

test('what you are owed by a household is counted once, from both its rats', () => {
  const b = myBalance(settleUp(records, [], households, 'Ana'), 'Ana');
  assert.deepEqual([cents(b.owed), cents(b.owe), b.owedRats], [150, 0, 2]);
});
