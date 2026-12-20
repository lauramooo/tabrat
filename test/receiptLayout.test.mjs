// The rows of a receipt, worked out from where the phone's text reader found each piece of print
// (src/utils/receiptLayout.ts). What matters: an amount lands on the row of the words it was printed
// beside however the photo was tilted, and the tilt reported is the one to take out.
import test from 'node:test';
import assert from 'node:assert/strict';
import { receiptRows } from '../src/utils/receiptLayout.ts';

const LINES = [
  ['Corner Cafe', null], ['Table 12, guests 4', null],
  ['Chicken sandwich', '14.50'], ['Large fries', '6.00'], ['House salad', '9.50'], ['Iced tea', '3.25'],
  ['Margherita pizza', '17.50'], ['Sparkling water', '4.00'], ['Subtotal', '54.75'], ['Tax', '4.38'], ['Total', '59.13'],
];
/** A made-up receipt as the reader would report it: names at the left, amounts at the right, the whole page turned by `deg`. */
function page(deg, { indent = null } = {}) {
  const rad = (deg * Math.PI) / 180, cx = 600, cy = 800;
  const turn = ([x, y]) => [cx + (x - cx) * Math.cos(rad) - (y - cy) * Math.sin(rad), cy + (x - cx) * Math.sin(rad) + (y - cy) * Math.cos(rad)];
  const box = (text, x, y, w) => ({ text, tl: turn([x, y]), tr: turn([x + w, y]), bl: turn([x, y + 30]), br: turn([x + w, y + 30]) });
  const pieces = [];
  LINES.forEach(([name, amount], i) => {
    const y = 200 + i * 60;
    pieces.push(box(name, i === indent ? 180 : 100, y, name.length * 22));
    if (amount) pieces.push(box(amount, 1000, y, 100));
  });
  // Handed over in no particular order, as a reader may.
  return { width: 1200, height: 1600, pieces: pieces.reverse() };
}
const rowOf = (text, word) => text.split('\n').find((l) => l.includes(word)) ?? '';

for (const deg of [0, 4, -7, 12, 25]) {
  test(`a photo turned ${deg}° still has every amount on its own line's row`, () => {
    const r = receiptRows(page(deg));
    assert.ok(Math.abs(r.tilt - deg) < 0.2, `tilt measured ${r.tilt}`);
    assert.equal(r.rows, LINES.length);
    for (const [name, amount] of LINES) if (amount) assert.ok(rowOf(r.text, name).includes(amount), `${name} lost ${amount}:\n${r.text}`);
    assert.ok(!rowOf(r.text, 'Corner Cafe').match(/\d\.\d\d/));
  });
}

test('a photo taken on its side is reported as a quarter turn, to be turned upright', () => {
  const r = receiptRows(page(90));
  assert.ok(Math.abs(r.tilt - 90) < 0.2, `tilt measured ${r.tilt}`);
  assert.ok(rowOf(r.text, 'Iced tea').includes('3.25'));
});

test('rows read top to bottom and a line printed indented starts further right than its neighbours', () => {
  const r = receiptRows(page(6, { indent: 3 }));
  const names = r.text.split('\n').map((l) => l.replace(/^\d+\s+\[[^\]]*\]\s/, '').split('   ')[0]);
  assert.deepEqual(names, LINES.map(([n]) => n));
  const start = (word) => Number(rowOf(r.text, word).match(/\[\s*(\d+)/)[1]);
  assert.ok(start('Large fries') > start('Chicken sandwich') + 3);
  assert.equal(start('House salad'), start('Chicken sandwich'));
});

test('nothing read gives no rows rather than an error', () => {
  assert.deepEqual(receiptRows({ width: 10, height: 10, pieces: [] }), { rows: 0, tilt: 0, text: '', fit: 0 });
});
