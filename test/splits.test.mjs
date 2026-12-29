// How an expense is shared out to the cent, and what an edit writes into its history.
import test from 'node:test';
import assert from 'node:assert/strict';
import { equalShares, oddCentNote, splitByWeights } from '@/utils/calculator';
import { describeChanges, reopenedBalances, withRevision, REVISION_LIMIT } from '@/utils/revisions';

const sum = (xs) => Math.round(xs.reduce((a, b) => a + b, 0) * 100) / 100;

test('an even split adds up exactly, and the payer takes the odd cent', () => {
  const shares = equalShares(100, ['Ben', 'Ana', 'Cal'], 'Ana');
  assert.deepEqual(shares, [{ name: 'Ben', amount: 33.33 }, { name: 'Ana', amount: 33.34 }, { name: 'Cal', amount: 33.33 }]);
  assert.equal(sum(shares.map((s) => s.amount)), 100);
  assert.equal(oddCentNote(100, ['Ben', 'Ana', 'Cal'], 'Ana', 'USD'), '$33.33 each; Ana covers the extra 1¢');
});

test('a split that divides evenly says nothing about cents', () => {
  assert.equal(oddCentNote(90, ['Ben', 'Ana', 'Cal'], 'Ana', 'USD'), null);
});

test('several odd cents go one each, payer first', () => {
  const shares = equalShares(10, ['A', 'B', 'C'], 'C'); // 1000¢ / 3 = 333 r1
  assert.equal(shares.find((s) => s.name === 'C').amount, 3.34);
  const four = equalShares(0.03, ['A', 'B', 'C', 'D'], 'B'); // 3¢ over 4 people
  assert.deepEqual(four.map((s) => s.amount), [0.01, 0.01, 0.01, 0]);
});

test('percent and share splits add up to the cent', () => {
  assert.deepEqual(splitByWeights(100, [50, 30, 20]), [50, 30, 20]);
  const thirds = splitByWeights(10, [1, 1, 1]);
  assert.equal(sum(thirds), 10);
  const shares = splitByWeights(99.99, [2, 1, 1]); // a couple counts twice
  assert.equal(sum(shares), 99.99);
  assert.ok(Math.abs(shares[0] - 2 * shares[1]) <= 0.02);
  assert.deepEqual(splitByWeights(50, [0, 1]), [0, 50]);
});

const base = {
  id: 'r1', date: '2026-12-01T10:00:00Z', restaurantName: 'Dinner', total: 84, currency: 'USD', people: ['Ana', 'Ben'], itemCount: 1,
  paidByName: 'Ana', personAmounts: [{ name: 'Ana', amount: 42 }, { name: 'Ben', amount: 42 }],
};

test('an edit is described in plain words', () => {
  const after = { ...base, total: 92, people: ['Ana', 'Ben', 'Cal'], personAmounts: [{ name: 'Ana', amount: 30.67 }, { name: 'Ben', amount: 30.67 }, { name: 'Cal', amount: 30.66 }] };
  assert.deepEqual(describeChanges(base, after), [
    'Total $84.00 → $92.00',
    'Added Cal',
    "Ana's share $42.00 → $30.67",
    "Ben's share $42.00 → $30.67",
  ]);
});

test('nothing changed writes nothing, and history is capped', () => {
  assert.equal(withRevision(base, describeChanges(base, { ...base }), 'Ana'), base);
  let r = base;
  for (let i = 0; i < REVISION_LIMIT + 5; i++) r = withRevision(r, [`change ${i}`], 'Ana');
  assert.equal(r.revisions.length, REVISION_LIMIT);
  assert.deepEqual(r.revisions.at(-1).changes, [`change ${REVISION_LIMIT + 4}`]);
});

test('an edit that un-settles someone who had paid up is caught', () => {
  // Ben had paid Ana back in full; raising the bill reopens $4 for him. Cal never paid anything, so isn't "settled".
  const before = [];
  const after = [{ from: 'Ben', to: 'Ana', amount: 4 }];
  assert.deepEqual(reopenedBalances(before, after, [{ from: 'Ben', to: 'Ana' }]), [{ name: 'Ben', amount: 4 }, { name: 'Ana', amount: -4 }]);
  assert.deepEqual(reopenedBalances(before, after, []), []);
  // Someone who already owed isn't "reopened" by a change.
  assert.deepEqual(reopenedBalances([{ from: 'Ben', to: 'Ana', amount: 2 }], after, [{ from: 'Ben', to: 'Ana' }]), []);
});
