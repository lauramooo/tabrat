// The hidden games' rules: Rat conga's line moves, grows and crashes as it should and takes turns in order; Trap
// dodge always leaves somewhere to hop, warns less and traps more as it goes; and a swipe reads by its longer side.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { advance, newPack, placeCheese, queueTurn, START_RATS, stepMs } from '@/utils/ratPack';
import { makeWave, MOST_TRAPS, TILES } from '@/utils/trapDodge';
import { swipeWay } from '@/utils/swipe';
import { seeded } from '@/utils/seeded';

describe('rat conga', () => {
  it('starts with three rats in a row, heading right, the cheese off the line', () => {
    const p = newPack(12, 14, seeded(1));
    assert.equal(p.rats.length, START_RATS);
    assert.deepEqual(p.rats, [p.rats[0], p.rats[0] - 1, p.rats[0] - 2]);
    assert.ok(!p.rats.includes(p.cheese));
  });

  it('a step moves the line one cell, the rats following the leader', () => {
    const p = { cols: 5, rows: 5, rats: [12, 11, 10], heading: 'right', cheese: 0 };
    const { pack, ate, crashed } = advance(p, 'down', seeded(2));
    assert.deepEqual(pack.rats, [17, 12, 11]);
    assert.equal(ate, false);
    assert.equal(crashed, false);
  });

  it('a cheese adds a rat at the back and puts a new cheese on a free cell', () => {
    const p = { cols: 5, rows: 5, rats: [12, 11, 10], heading: 'right', cheese: 13 };
    const { pack, ate } = advance(p, 'right', seeded(3));
    assert.equal(ate, true);
    assert.deepEqual(pack.rats, [13, 12, 11, 10]);
    assert.ok(!pack.rats.includes(pack.cheese) && pack.cheese >= 0);
  });

  it('the edge and the line itself end it — but the head may take the cell the tail is leaving', () => {
    assert.equal(advance({ cols: 5, rows: 5, rats: [14, 13, 12], heading: 'right', cheese: 0 }, 'right', seeded(4)).crashed, true);
    // A square of four: the head goes where the tail was.
    const loop = { cols: 5, rows: 5, rats: [6, 1, 0, 5], heading: 'right', cheese: 24 };
    assert.equal(advance(loop, 'left', seeded(5)).crashed, false);
    const bite = { cols: 5, rows: 5, rats: [6, 1, 0, 5, 10], heading: 'right', cheese: 24 };
    assert.equal(advance(bite, 'left', seeded(5)).crashed, true);
  });

  it('keeps up to two turns, never straight back on itself', () => {
    assert.deepEqual(queueTurn([], 'right', 'left'), []);
    assert.deepEqual(queueTurn([], 'right', 'right'), []);
    assert.deepEqual(queueTurn([], 'right', 'up'), ['up']);
    assert.deepEqual(queueTurn(['up'], 'right', 'left'), ['up', 'left']);
    assert.deepEqual(queueTurn(['up', 'left'], 'right', 'down'), ['up', 'left']);
  });

  it('no cheese left when the board is full; steps get quicker as the line grows, to a floor', () => {
    assert.equal(placeCheese(2, 1, [0, 1], seeded(6)), -1);
    assert.ok(stepMs(10) < stepMs(3));
    assert.equal(stepMs(500), 95);
  });
});

describe('trap dodge', () => {
  it('every wave leaves at least three tiles to hop to, and the cheese is never on a trap or under the rat', () => {
    const rand = seeded(7);
    for (let n = 1; n <= 200; n++) {
      const rat = Math.floor(rand() * TILES);
      const w = makeWave(n, rat, rand);
      assert.ok(w.traps.length >= 1 && w.traps.length <= MOST_TRAPS);
      assert.equal(new Set(w.traps).size, w.traps.length);
      assert.ok(w.traps.every((t) => t >= 0 && t < TILES));
      if (w.cheese !== null) assert.ok(!w.traps.includes(w.cheese) && w.cheese !== rat);
    }
  });

  it('more traps and less warning as the waves go on, never under the floor', () => {
    const r = seeded(8);
    assert.ok(makeWave(1, 4, r).traps.length < makeWave(30, 4, r).traps.length);
    assert.ok(makeWave(1, 4, r).warnMs > makeWave(20, 4, r).warnMs);
    assert.equal(makeWave(1000, 4, r).warnMs, 420);
  });
});

describe('swipes', () => {
  it('reads a drag by its longer side, once it’s long enough', () => {
    assert.equal(swipeWay(40, 5), 'right');
    assert.equal(swipeWay(-40, 10), 'left');
    assert.equal(swipeWay(3, -60), 'up');
    assert.equal(swipeWay(0, 30), 'down');
    assert.equal(swipeWay(5, 5), null);
  });
});
