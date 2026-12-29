// Rat math's 100 levels: every problem's answer is a whole number and is right for the problem as written (worked
// out here from the text, not from the generator), every set is full, and the blocks cover the levels.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { BLOCKS, LEVEL_COUNT, PER_LEVEL, levelInfo, makeSet } from '@/utils/mathLevels';

// A fixed sequence, so a failure can be reproduced.
function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
}

const SUPERSCRIPT = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const FRACTION = { '½': 1 / 2, '⅓': 1 / 3, '¼': 1 / 4, '⅕': 1 / 5, '⅒': 1 / 10, '⅔': 2 / 3, '¾': 3 / 4, '⅖': 2 / 5, '⅗': 3 / 5 };
const gcd = (a, b) => (b === 0 ? a : gcd(b, a % b));

// The written maths as JavaScript.
function evaluate(expr) {
  const js = expr
    .replaceAll('−', '-').replaceAll('×', '*').replaceAll('÷', '/')
    .replace(/√(\d+)/g, 'Math.sqrt($1)')
    .replace(/(\d+)([⁰¹²³⁴⁵⁶⁷⁸⁹]+)/g, (_, base, exp) => `(${base}**${[...exp].map((c) => SUPERSCRIPT.indexOf(c)).join('')})`);
  return Function(`return (${js});`)();
}

// Whether `answer` is right for `text`, worked out the way a person would read it.
function isRight(text, answer) {
  let m;
  // An equation: put the answer in for ? or x, and both sides must match.
  if (text.includes('=')) {
    const put = text
      .replaceAll('?', `(${answer})`)
      .replace(/(\d)x/g, `$1*(${answer})`).replaceAll('x', `(${answer})`)
      .replace(/(\d)\(/g, '$1*(');
    const [lhs, rhs] = put.split('=');
    return evaluate(lhs) === evaluate(rhs);
  }
  if ((m = text.match(/^Highest common factor of (\d+) and (\d+)$/))) return gcd(+m[1], +m[2]) === answer;
  if ((m = text.match(/^Lowest common multiple of (\d+) and (\d+)$/))) return (+m[1] * +m[2]) / gcd(+m[1], +m[2]) === answer;
  if ((m = text.match(/^Average of (.+) and (\d+)$/))) {
    const xs = [...m[1].split(', '), m[2]].map(Number);
    return xs.reduce((s, x) => s + x, 0) / xs.length === answer;
  }
  if ((m = text.match(/^(\d+)% of (\d+)$/))) return (+m[1] * +m[2]) / 100 === answer;
  if ((m = text.match(/^(\d+)% more than (\d+)$/))) return +m[2] + (+m[1] * +m[2]) / 100 === answer;
  if ((m = text.match(/^(\d+)% off (\d+)$/))) return +m[2] - (+m[1] * +m[2]) / 100 === answer;
  if ((m = text.match(/^(\d+)% tip on (\d+)$/))) return (+m[1] * +m[2]) / 100 === answer;
  if ((m = text.match(/^(.) of (\d+)$/))) return Math.round(FRACTION[m[1]] * +m[2] * 1e6) / 1e6 === answer;
  return evaluate(text) === answer;
}

describe('rat math levels', () => {
  it('has 100 levels in ten blocks of ten', () => {
    assert.equal(LEVEL_COUNT, 100);
    assert.equal(BLOCKS.length, 10);
    assert.equal(BLOCKS[9].last, 100);
  });

  for (let level = 1; level <= LEVEL_COUNT; level++) {
    it(`level ${level} (${levelInfo(level).name}) has a full set of right, whole answers`, () => {
      for (let seed = 1; seed <= 60; seed++) {
        const set = makeSet(level, seeded(seed * 7919 + level));
        assert.equal(set.length, PER_LEVEL);
        for (const p of set) {
          assert.ok(Number.isInteger(p.answer), `${p.text} = ${p.answer}`);
          assert.ok(isRight(p.text, p.answer), `${p.text} ≠ ${p.answer}`);
        }
      }
    });
  }

  it('needs no minus key before going below zero (level 66)', () => {
    for (let level = 1; level < 66; level++) {
      for (let seed = 1; seed <= 60; seed++) {
        for (const p of makeSet(level, seeded(seed))) assert.ok(p.answer >= 0, `level ${level}: ${p.text}`);
      }
    }
  });

  it('every level has its own name', () => {
    const names = Array.from({ length: LEVEL_COUNT }, (_, i) => levelInfo(i + 1).name);
    assert.equal(new Set(names).size, LEVEL_COUNT);
  });
});
