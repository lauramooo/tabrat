// The scan function's own reading rules (supabase/functions/read-receipt/receipt.ts): the model copies
// what's printed, and this code decides what each line comes to and whether the receipt adds up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { extractJson, itemsSoFar, settle } from '../supabase/functions/read-receipt/receipt.ts';

const reading = (items, rest = {}) => ({ items, subtotal: null, tax: 0, tip: 0, extraCharges: [], total: 0, ...rest });

test('add-ons that cost extra are added to their line by code, not by the model', () => {
  const s = settle(reading(
    [{ name: 'Best BBQ Combo', quantity: 1, price: 21, addOns: [{ name: 'Brisket', price: 2 }] }, { name: 'Cornbread', quantity: 1, price: 6 }],
    { subtotal: 29, tax: 2.03, total: 31.03 }));
  assert.equal(s.ok, true);
  assert.deepEqual(s.receipt.items.map((i) => i.price), [23, 6]);
  assert.deepEqual(s.receipt.items[0].addOns, [{ name: 'Brisket', price: 2 }]);
});

test('a dish printed at nothing with its amount on the chosen option comes to the option', () => {
  const s = settle(reading(
    [{ name: 'Sodas', quantity: 1, price: null, addOns: [{ name: 'Pepsi', price: 3 }] }, { name: 'Ribs', quantity: 1, price: 0, addOns: [{ name: '4 Bones', price: 21 }] }],
    { subtotal: 24, total: 24 }));
  assert.equal(s.ok, true);
  assert.deepEqual(s.receipt.items.map((i) => i.price), [3, 21]);
});

test('a till that prints add-on amounts already inside the line is read that way, told by the subtotal', () => {
  const s = settle(reading(
    [{ name: 'Chicken', quantity: 1, price: 19.09, addOns: [{ name: 'Mushroom', price: 1.8 }] }, { name: 'Wings', quantity: 1, price: 11.87 }],
    { subtotal: 30.96, tax: 2, total: 32.96 }));
  assert.equal(s.ok, true);
  assert.deepEqual(s.receipt.items.map((i) => i.price), [19.09, 11.87]);
  assert.deepEqual(s.receipt.items[0].addOns, [{ name: 'Mushroom', price: 1.8 }]);
});

test('ten cents out is not close enough', () => {
  const s = settle(reading([{ name: 'Beef Wellington', quantity: 1, price: 31.85 }, { name: 'Chicken', quantity: 1, price: 26.95 }], { subtotal: 58.9, total: 58.9 }));
  assert.equal(s.ok, false);
  assert.match(s.why, /add up to 58\.80.*subtotal is 58\.90/);
});

test('a subtotal printed after a comp has come off still adds up', () => {
  const s = settle(reading([{ name: 'Pasta', quantity: 1, price: 19.95 }, { name: 'Cake', quantity: 1, price: 10 }],
    { subtotal: 10, tax: 0.66, extraCharges: [{ name: 'Comp', amount: 19.95, isDiscount: true }], total: 10.66 }));
  assert.equal(s.ok, true);
});

test('no printed subtotal: the lines must reach the total, with tax on top or already inside', () => {
  const inside = settle(reading([{ name: 'Souvlaki', quantity: 2, price: 24 }, { name: 'Salad', quantity: 1, price: 10.5 }], { tax: 4.1, total: 34.5 }));
  assert.equal(inside.ok, true);
  assert.equal(inside.receipt.tax, 0);
  assert.equal(inside.receipt.subtotal, 34.5);
  const onTop = settle(reading([{ name: 'Soup', quantity: 1, price: 10 }], { tax: 0.8, total: 10.8 }));
  assert.equal(onTop.ok, true);
  assert.equal(onTop.receipt.tax, 0.8);
  assert.equal(settle(reading([{ name: 'Soup', quantity: 1, price: 10 }], { tax: 0.8, total: 12 })).ok, false);
});

test('totals that do not reconcile are caught', () => {
  const s = settle(reading([{ name: 'Soup', quantity: 1, price: 10 }], { subtotal: 10, tax: 1, total: 12 }));
  assert.equal(s.ok, false);
  assert.match(s.why, /printed total is 12\.00/);
});

test('a cash and a card total: the lines answer to the cash one', () => {
  const s = settle(reading([{ name: 'Beer', quantity: 1, price: 10 }], { subtotal: 10, tax: 1, total: 11, cashTotal: 11, cardTotal: 11.44, cardTotalLabel: 'Non-Cash' }));
  assert.equal(s.ok, true);
  assert.equal(s.receipt.cardTotal, 11.44);
});

test('two prices of the same dish exchanged are caught although the sum is right', () => {
  const swapped = settle(reading([{ name: 'Lomo Saltado', quantity: 1, price: 72 }, { name: 'Lomo Saltado', quantity: 3, price: 27 }], { subtotal: 99, total: 99 }));
  assert.equal(swapped.ok, false);
  assert.match(swapped.why, /exchanged/);
  const right = settle(reading([{ name: 'Lomo Saltado', quantity: 1, price: 27 }, { name: 'Lomo Saltado', quantity: 3, price: 72 }], { subtotal: 99, total: 99 }));
  assert.equal(right.ok, true);
});

test('amounts sent as text, a discount sent with a minus, junk where a list should be', () => {
  const s = settle({ items: [{ name: ' Taco ', quantity: '2', price: '$8.00', modifiers: 'no', addOns: [{ name: '', price: 5 }] }], subtotal: '8.00', tax: '0', tip: null,
    extraCharges: [{ name: 'Coupon', amount: -2 }], total: 6 });
  assert.equal(s.ok, true);
  assert.deepEqual(s.receipt.items, [{ name: 'Taco', quantity: 2, price: 8 }]);
  assert.deepEqual(s.receipt.extraCharges, [{ name: 'Coupon', amount: 2, isDiscount: true }]);
});

test('nothing read is never ok', () => {
  assert.equal(settle(null).ok, false);
  assert.equal(settle(extractJson('I cannot read this image.')).ok, false);
  assert.equal(settle(reading([])).ok, false);
});

test('lines are shown as they finish arriving, each at what it comes to', () => {
  const whole = '{"restaurantName":"X","items":[{"name":"Burger","quantity":1,"price":12,"modifiers":["a [b]"],"addOns":[{"name":"bacon","price":2}]},{"name":"Tap water","quantity":1,"price":null},{"name":"Beer","quantity":2,"price":14}],"subtotal":28}';
  assert.deepEqual(itemsSoFar(whole), [{ name: 'Burger', price: 14 }, { name: 'Beer ×2', price: 14 }]);
  assert.deepEqual(itemsSoFar(whole.slice(0, whole.indexOf('{"name":"Tap'))), [{ name: 'Burger', price: 14 }]);
  assert.deepEqual(itemsSoFar(whole.slice(0, 40)), []);
});

test('one line whose amount is hidden by a fold is given what the subtotal leaves', () => {
  const lines = (chicken) => [{ name: 'Chicken', quantity: 1, price: chicken, addOns: [{ name: 'Mushroom', price: 1.8 }] }, { name: 'Dumplings', quantity: 1, price: null, priceUnreadable: true }, { name: 'Wings', quantity: 1, price: 11.87 }];
  // The add-on can only be inside the chicken's amount here: added on, the lines would already pass the subtotal.
  const s = settle(reading(lines(19.09), { subtotal: 31.96, tax: 2, total: 33.96 }));
  assert.equal(s.ok, true);
  assert.deepEqual(s.receipt.items.map((i) => i.price), [19.09, 1, 11.87]);
  // Room left either way the add-on is read: which is a guess, so none is made.
  assert.equal(settle(reading(lines(19.09), { subtotal: 36.63, tax: 2, total: 38.63 })).ok, false);
  // Two hidden lines can't both be worked out.
  const two = settle(reading([{ name: 'A', quantity: 1, price: null, priceUnreadable: true }, { name: 'B', quantity: 1, price: null, priceUnreadable: true }], { subtotal: 10, total: 10 }));
  assert.equal(two.ok, false);
});

test('a subtotal the till has already counted a fee into', () => {
  const s = settle(reading([{ name: 'Dinner', quantity: 1, price: 422 }],
    { subtotal: 434.66, tax: 35.3, extraCharges: [{ name: 'Payment Method Charge', amount: 12.66 }, { name: 'Large Party', amount: 84.4 }], total: 554.36 }));
  assert.equal(s.ok, true);
  assert.equal(s.receipt.subtotal, 422);
  assert.equal(s.receipt.total, 554.36);
});

test('a tip written in after the total was printed', () => {
  const s = settle(reading([{ name: 'Dinner', quantity: 1, price: 164.3 }],
    { subtotal: 164.3, tax: 10.88, tip: 6.74, extraCharges: [{ name: 'Gratuity', amount: 29.57 }], total: 204.75 }));
  assert.equal(s.ok, true);
  assert.equal(s.receipt.total, 211.49);
});

const { sameMoney, readTwice, FIRST_MODEL, RETRY_MODEL } = await import('../supabase/functions/read-receipt/receipt.ts');
const good = reading([{ name: 'Goddess Chicken', quantity: 1, price: 16 }, { name: 'Blueberry Bliss', quantity: 1, price: 7 }, { name: 'Side', quantity: 1, price: null }], { subtotal: 23, total: 23 });
const slid = reading([{ name: 'Goddess Chicken', quantity: 1, price: 16, addOns: [{ name: 'Breaded', price: 7 }] }, { name: 'Blueberry Bliss', quantity: 1, price: null }], { subtotal: 23, total: 23 });

test('two readings agree on the money whatever they call the free lines', () => {
  const other = reading([{ name: 'GODDESS CHICKEN', quantity: 1, price: 16 }, { name: 'Blueberry Bliss', quantity: 1, price: 7 }], { subtotal: 23, total: 23 });
  assert.equal(sameMoney(settle(good).receipt, settle(other).receipt), true);
  assert.equal(sameMoney(settle(good).receipt, settle(slid).receipt), false);
  const moved = reading([{ name: 'Goddess Chicken', quantity: 1, price: null }, { name: 'Blueberry Bliss', quantity: 1, price: 16 }, { name: 'Side', quantity: 1, price: 7 }], { subtotal: 23, total: 23 });
  assert.equal(sameMoney(settle(good).receipt, settle(moved).receipt), false);
});

test('two first reads that agree are the answer, with no third read', async () => {
  const asked = [];
  const out = await readTwice(async (model) => { asked.push(model); return good; });
  assert.equal(out.path, 'agreed');
  assert.deepEqual(asked, [FIRST_MODEL, FIRST_MODEL]);
});

test('first reads that both add up but differ go to the stronger model', async () => {
  let retried = false;
  const out = await readTwice(async (model, which) => (model === RETRY_MODEL ? good : which === 0 ? slid : good), { retry: () => { retried = true; } });
  assert.equal(out.path, 'retry');
  assert.equal(retried, true);
  assert.deepEqual(out.receipt.items.map((i) => i.price), [16, 7, 0]);
});

test('a first read that failed outright leaves the other, if it adds up', async () => {
  const out = await readTwice(async (model, which) => { if (which === 1) throw new Error('dropped'); return good; });
  assert.equal(out.path, 'one');
});

test('nothing adding up anywhere still hands back the best there is, marked not ok', async () => {
  const off = reading([{ name: 'Soup', quantity: 1, price: 9 }], { subtotal: 10, total: 10 });
  const out = await readTwice(async () => off);
  assert.equal(out.ok, false);
  assert.equal(out.path, 'retry-unsettled');
  await assert.rejects(readTwice(async () => null));
});

test('a cancelled scan is not sent to the stronger model', async () => {
  const asked = [];
  const out = await readTwice(async (model, which) => { asked.push(model); return which === 0 ? slid : good; }, { stopped: async () => true });
  assert.equal(asked.includes(RETRY_MODEL), false);
  assert.equal(out.path, 'retry-unsettled');
});

test('three readings that all add up and all differ are handed over marked for checking', async () => {
  const third = reading([{ name: 'Goddess Chicken', quantity: 1, price: null }, { name: 'Blueberry Bliss', quantity: 1, price: 16 }, { name: 'Side', quantity: 1, price: 7 }], { subtotal: 23, total: 23 });
  const out = await readTwice(async (model, which) => (model === RETRY_MODEL ? third : which === 0 ? slid : good));
  assert.equal(out.ok, false);
  assert.match(out.why, /disagree/);
});

// The notification for a scan that finished after the app was left.
import { isPushAddress, scanNotice } from '../supabase/functions/read-receipt/receipt.ts';

test('a notification is only ever sent to an Expo push address', () => {
  assert.equal(isPushAddress('ExponentPushToken[abc123-DEF_456]'), true);
  assert.equal(isPushAddress('ExpoPushToken[abc123]'), true);
  for (const bad of [null, undefined, '', 42, 'https://example.com', 'ExponentPushToken[]', 'ExponentPushToken[a b]', 'xExponentPushToken[abc]', 'ExponentPushToken[abc]\nmore'])
    assert.equal(isPushAddress(bad), false, String(bad));
});

test('the notification names the place when the receipt had one, and says so when the read failed', () => {
  assert.deepEqual(scanNotice({ receipt: { restaurantName: 'Corner Cafe' } }), { title: 'Your receipt is ready', body: 'Corner Cafe has been read. Open Tab Rat to split it.' });
  assert.deepEqual(scanNotice({ receipt: { restaurantName: null } }), { title: 'Your receipt is ready', body: 'Open Tab Rat to split it.' });
  assert.deepEqual(scanNotice(null), { title: "Couldn't read that receipt", body: 'Open Tab Rat to try again.' });
});
