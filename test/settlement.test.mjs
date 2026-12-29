// Who owes who: simplified (as few payments as possible) and pair by pair ("Simplify debts" off).
import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateTripSettlement } from '@/utils/calculator';

const round = (list) => list.map((t) => ({ ...t, amount: Math.round(t.amount * 100) / 100 }));
// Ana covers Ben's dinner; Ben covers Cal's taxi.
const chain = [
  { paidByName: 'Ana', personAmounts: [{ name: 'Ben', amount: 30 }] },
  { paidByName: 'Ben', personAmounts: [{ name: 'Cal', amount: 30 }] },
];

test('simplified routes Cal straight to Ana', () => {
  assert.deepEqual(round(calculateTripSettlement(chain)), [{ from: 'Cal', to: 'Ana', amount: 30 }]);
});

test('pair by pair keeps each debt between the two who shared it', () => {
  assert.deepEqual(round(calculateTripSettlement(chain, { simplify: false })), [
    { from: 'Ben', to: 'Ana', amount: 30 },
    { from: 'Cal', to: 'Ben', amount: 30 },
  ]);
});

test('pair by pair still nets two people against each other', () => {
  const tabs = [
    { paidByName: 'Ana', personAmounts: [{ name: 'Ben', amount: 30 }] },
    { paidByName: 'Ben', personAmounts: [{ name: 'Ana', amount: 10 }] },
  ];
  assert.deepEqual(round(calculateTripSettlement(tabs, { simplify: false })), [{ from: 'Ben', to: 'Ana', amount: 20 }]);
});

// A payment counts like covering the other's share (paymentTabs), so paying more than owed turns the
// difference around instead of being lost.
test('an overpayment flips who owes whom', () => {
  const tabs = [
    { paidByName: 'Ana', personAmounts: [{ name: 'Ben', amount: 30 }] },
    { paidByName: 'Ben', personAmounts: [{ name: 'Ana', amount: 35 }] }, // Ben paid Ana back $35
  ];
  for (const simplify of [true, false]) {
    assert.deepEqual(round(calculateTripSettlement(tabs, { simplify })), [{ from: 'Ana', to: 'Ben', amount: 5 }]);
  }
});

// "I paid" from the view-only web link: nothing moves until a member confirms it.
test('every payment counts at once, the view-only link\'s too; copied ones never', async () => {
  const { countedPayments } = await import('@/utils/useSettleUp');
  const link = { id: 'link-1', from: 'Ben', to: 'Ana', amount: 30, date: '2026-12-01', confirmed: false, viaLink: true };
  const old = { id: 'p-1', from: 'Cal', to: 'Ana', amount: 5, date: '2026-12-01', confirmed: false }; // an older version's unconfirmed payment
  const copied = { id: 'bill:x', from: 'Cal', to: 'Ana', amount: 5, date: '2026-12-01' };
  assert.deepEqual(countedPayments([link, old, copied]).map((p) => p.id), ['link-1', 'p-1']);
  assert.ok(countedPayments([link, old]).every((p) => p.confirmed !== false));
});
