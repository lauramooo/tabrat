import assert from 'node:assert/strict';
import { test } from 'node:test';

const { defaultShares, percentsError, percentsFrom, splitFromPercents } = await import('../src/utils/groupKinds.ts');

test('a usual split opens in Edit group as it was saved', () => {
  assert.deepEqual(percentsFrom({ Ana: 70, Ben: 30 }, ['Ana', 'Ben']), { Ana: '70', Ben: '30' });
  assert.deepEqual(splitFromPercents({ Ana: '70', Ben: '30' }, ['Ana', 'Ben']), { Ana: 70, Ben: 30 });
});

test('weights that are not percents still open adding up to 100', () => {
  const people = ['Ana', 'Ben', 'Cy'];
  assert.equal(percentsError(percentsFrom({ Ana: 2, Ben: 2, Cy: 3 }, people), people), null);
});

test('one rat at 0 is kept, not turned into an equal split', () => {
  assert.deepEqual(defaultShares({ Ana: 100, Ben: 0 }, ['Ana', 'Ben']), { Ana: '100', Ben: '0' });
});

test('equal, or not covering everyone, is an equal split', () => {
  assert.equal(percentsFrom(undefined, ['Ana', 'Ben']), null);
  assert.equal(defaultShares({ Ana: 50, Ben: 50 }, ['Ana', 'Ben']), null);
  assert.equal(defaultShares({ Ana: 70, Ben: 30 }, ['Ana', 'Ben', 'Cy']), null);
});

test('percents that miss 100 are refused', () => {
  assert.match(percentsError({ Ana: '60', Ben: '30' }, ['Ana', 'Ben']), /90%/);
});
