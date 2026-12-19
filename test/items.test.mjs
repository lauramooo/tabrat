// Add-ons: what a scan sends is made safe once, and a line bought several times splits into units that add back up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanScannedItem, extrasTotal, itemNoteLine, shareOut, splitIntoUnits, unitCount } from '@/utils/items';
import { useSplitStore } from '@/store/useSplitStore';

const sum = (list) => Math.round(list.reduce((s, n) => s + n, 0) * 100) / 100;
const scan = (items, rest = {}) => useSplitStore.getState().setReceiptData({ items, subtotal: 0, tax: 0, tip: 0, total: 0, ...rest });
const billItems = () => useSplitStore.getState().items;

test('a clean read is left as it was', () => {
  const item = cleanScannedItem({ name: 'Burger', price: 14, quantity: 1, modifiers: ['with fries'], addOns: [{ name: 'add bacon', price: 2 }] });
  assert.deepEqual(item, { name: 'Burger', price: 14, quantity: 1, modifiers: ['with fries'], addOns: [{ name: 'add bacon', price: 2 }] });
});

test('amounts sent as text become numbers', () => {
  const item = cleanScannedItem({ name: 'Eggs', price: '12.50', quantity: '1', addOns: [{ name: 'Extra egg', price: '$2.50' }] });
  assert.equal(item.price, 12.5);
  assert.equal(item.addOns[0].price, 2.5);
  assert.equal(typeof item.quantity, 'number');
});

test('blank notes are dropped, repeats are kept, an add-on with no name is dropped', () => {
  const item = cleanScannedItem({ name: 'Wings', price: 10, quantity: 1, modifiers: ['', '   ', 'Buffalo', 'Buffalo', null], addOns: [{ name: ' ', price: 1 }, { price: 2 }] });
  assert.deepEqual(item.modifiers, ['Buffalo', 'Buffalo']);
  assert.equal(item.addOns, undefined);
});

test('a line sent without its add-ons has them added on', () => {
  const item = cleanScannedItem({ name: 'Ribs', price: 0, quantity: 1, addOns: [{ name: '4 Bones', price: 21 }] });
  assert.equal(item.price, 21);
});

test('a free add-on is a note; one with a minus is a note saying what it took off', () => {
  const item = cleanScannedItem({ name: 'Beer', price: 6, quantity: 1, addOns: [{ name: 'Happy hour', price: -2 }, { name: 'No foam', price: 0 }] });
  assert.equal(item.price, 6);
  assert.equal(item.addOns, undefined);
  assert.deepEqual(item.modifiers, ['Happy hour −$2.00', 'No foam']);
});

test('a weight is one line, not a number of units', () => {
  const item = cleanScannedItem({ name: 'Brisket', price: 30, quantity: 1.5 });
  assert.equal(item.quantity, 1);
  assert.equal(item.price, 30);
  assert.deepEqual(item.modifiers, ['Qty 1.5']);
});

test('cleaning twice changes nothing more', () => {
  const messy = { name: ' Beer ', price: '0', quantity: 1.5, modifiers: [' '], addOns: [{ name: 'Shot', price: 4 }, { name: 'Off', price: -1 }] };
  const once = cleanScannedItem(messy);
  assert.deepEqual(cleanScannedItem(once), once);
});

test('a scan with a text price lands on the bill as numbers and never a negative base', () => {
  scan([{ name: 'Soda', price: 0, quantity: 1, addOns: [{ name: 'Pepsi', price: '3.00' }] }]);
  const [soda] = billItems();
  assert.equal(soda.price, 3);
  assert.equal(extrasTotal(soda), 3);
  assert.ok(soda.price - extrasTotal(soda) >= 0);
});

test('shareOut is exact to the cent', () => {
  assert.deepEqual(shareOut(10, 3), [3.34, 3.33, 3.33]);
  assert.equal(sum(shareOut(0.05, 3)), 0.05);
  assert.equal(sum(shareOut(-1, 3)), -1);
});

test('two burgers with bacon split into two equal burgers', () => {
  scan([{ name: 'Burger', price: 28, quantity: 2, addOns: [{ name: 'add bacon', price: 4 }] }]);
  useSplitStore.getState().splitItemQty(billItems()[0].id);
  const units = billItems();
  assert.deepEqual(units.map((u) => u.price), [14, 14]);
  assert.deepEqual(units.map((u) => extrasTotal(u)), [2, 2]);
  assert.ok(units.every((u) => u.quantity === 1));
  assert.equal(new Set(units.flatMap((u) => [u.id, ...u.extras.map((e) => e.id)])).size, 4);
});

test('units always add back up to the line, add-ons included', () => {
  const line = { id: 'x', name: 'Taco', price: 10.01, quantity: 3, assignedTo: [], extras: [{ id: 'e', name: 'Guac', price: 1, quantity: 1, assignedTo: [] }] };
  const units = splitIntoUnits(line);
  assert.equal(units.length, 3);
  assert.equal(sum(units.map((u) => u.price)), 10.01);
  assert.equal(sum(units.map((u) => extrasTotal(u))), 1);
});

test('who had each unit is kept when Pay bakes the units in', () => {
  scan([{ name: 'Beer', price: 15, quantity: 3 }]);
  useSplitStore.getState().splitItemQtyAssigned(billItems()[0].id, [['a'], ['b'], []]);
  assert.deepEqual(billItems().map((u) => u.assignedTo), [['a'], ['b'], []]);
  assert.equal(sum(billItems().map((u) => u.price)), 15);
});

test('a line with a quantity that is not a whole number is never split', () => {
  const line = { id: 'w', name: 'Brisket', price: 30, quantity: 1.5, assignedTo: [] };
  assert.equal(unitCount(line), 1);
  assert.deepEqual(splitIntoUnits(line), [line]);
});

test('the add-ons that cost something lead the grey line', () => {
  const line = { id: 'p', name: 'Pizza', price: 20, quantity: 1, assignedTo: [], modifiers: ['Olives', 'Peppers'],
    extras: [{ id: 'f', name: 'Well done', price: 0, quantity: 1, assignedTo: [] }, { id: 'b', name: 'Bacon', price: 2, quantity: 1, assignedTo: [] }] };
  assert.equal(itemNoteLine(line), 'Bacon, Olives, Peppers, Well done');
});

test('a rescan takes the receipt name only when the bill has none of its own', () => {
  useSplitStore.getState().reset();
  scan([{ name: 'Soup', price: 5, quantity: 1 }], { restaurantName: 'Corner Cafe' });
  assert.equal(useSplitStore.getState().restaurantName, 'Corner Cafe');
  scan([{ name: 'Soup', price: 5, quantity: 1 }], { restaurantName: 'CORNER CAFE INC' });
  assert.equal(useSplitStore.getState().restaurantName, 'CORNER CAFE INC');
  useSplitStore.getState().setRestaurantName("Mia's birthday");
  scan([{ name: 'Soup', price: 5, quantity: 1 }], { restaurantName: 'Corner Cafe' });
  assert.equal(useSplitStore.getState().restaurantName, "Mia's birthday");
});
