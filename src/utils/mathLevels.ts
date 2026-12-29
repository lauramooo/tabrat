/**
 * Rat math's 100 levels, Kumon-style: one small step per level, ten blocks of ten (`BLOCKS`), and you move on only
 * by getting nearly all of a set right (`PASS_MARK` of `PER_LEVEL`). Counting on by one at level 1; equations with x
 * on both sides by 98; level 100 mixes the hardest half.
 *
 * Every answer is a whole number, so the keypad needs no decimal point. `rand` is passed in so the tests can
 * check every level with a fixed sequence.
 */
export type Problem = { text: string; answer: number };
export type Rand = () => number;
type Make = (rand: Rand) => Problem;

export const PER_LEVEL = 10;
export const PASS_MARK = 9;

const MINUS = '−';
const TIMES = '×';
const DIVIDE = '÷';

const int = (rand: Rand, lo: number, hi: number) => lo + Math.floor(rand() * (Math.max(lo, hi) - lo + 1));
const pick = <T,>(rand: Rand, xs: readonly T[]) => xs[Math.floor(rand() * xs.length)];
const gcd = (a: number, b: number): number => (b === 0 ? Math.abs(a) : gcd(b, a % b));
// A negative number in brackets, so "5 − (−3)" reads right.
const n = (x: number) => (x < 0 ? `(${MINUS}${-x})` : String(x));
const SUPERSCRIPT = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const power = (base: number, exp: number) => `${base}${String(exp).split('').map((d) => SUPERSCRIPT[Number(d)]).join('')}`;
// One of these, picked at random each problem.
const either = (...makes: Make[]): Make => (rand) => pick(rand, makes)(rand);

// ── Building blocks ────────────────────────────────────────────────────────────────────────────────────────────
const plus = (a: number, b: number): Problem => ({ text: `${a} + ${b}`, answer: a + b });
const minus = (a: number, b: number): Problem => ({ text: `${a} ${MINUS} ${b}`, answer: a - b });
const times = (a: number, b: number): Problem => ({ text: `${a} ${TIMES} ${b}`, answer: a * b });
const shared = (d: number, q: number): Problem => ({ text: `${d * q} ${DIVIDE} ${d}`, answer: q });

/** Adding to `max`: two numbers from `lo` that make no more than it. */
const addTo = (max: number, lo = 0): Make => (rand) => { const a = int(rand, lo, max - lo); return plus(a, int(rand, lo, max - a)); };
/** Taking away within `max`. */
const takeWithin = (max: number, lo = 0): Make => (rand) => { const a = int(rand, Math.max(lo, 1), max); return minus(a, int(rand, lo, a)); };
/** Adding `b` to 0–9 (counting on). */
const countOn = (b: number): Make => (rand) => plus(int(rand, 0, 9), b);
const countBack = (b: number): Make => (rand) => minus(int(rand, b, 9 + b), b);
/** The `table` times table, either way round, up to `top`. */
const table = (tables: readonly number[], top = 10): Make => (rand) => {
  const a = pick(rand, tables), b = int(rand, 1, top);
  return rand() < 0.5 ? times(a, b) : times(b, a);
};
const divideBy = (divisors: readonly number[], top = 10): Make => (rand) => shared(pick(rand, divisors), int(rand, 1, top));

/** Two numbers of `digits` digits, the ones adding with or without carrying. */
const addDigits = (aDigits: number, bDigits: number, carry?: boolean): Make => (rand) => {
  for (;;) {
    const a = int(rand, 10 ** (aDigits - 1), 10 ** aDigits - 1), b = int(rand, Math.max(1, 10 ** (bDigits - 1)), 10 ** bDigits - 1);
    if (carry === undefined || ((a % 10) + (b % 10) >= 10) === carry) return plus(a, b);
  }
};
const takeDigits = (aDigits: number, bDigits: number, borrow?: boolean): Make => (rand) => {
  for (;;) {
    const a = int(rand, 10 ** (aDigits - 1), 10 ** aDigits - 1), b = int(rand, Math.max(1, 10 ** (bDigits - 1)), 10 ** bDigits - 1);
    if (b > a) continue;
    if (borrow === undefined || (a % 10 < b % 10) === borrow) return minus(a, b);
  }
};

/** "a + ? = c" and friends: the answer is the missing number. */
const missingAdd = (max: number): Make => (rand) => {
  const a = int(rand, 0, max), b = int(rand, 0, max - a);
  return rand() < 0.5 ? { text: `${a} + ? = ${a + b}`, answer: b } : { text: `? + ${b} = ${a + b}`, answer: a };
};
const missingTake = (max: number): Make => (rand) => {
  const a = int(rand, 1, max), b = int(rand, 0, a);
  return { text: `${a} ${MINUS} ? = ${a - b}`, answer: b };
};

// A percentage of a number picked so the answer is whole: the base is a multiple of 100 ÷ gcd(p, 100).
const wholeBase = (rand: Rand, p: number, most: number) => (100 / gcd(p, 100)) * int(rand, 1, most);
const percentOf = (ps: readonly number[], most = 12): Make => (rand) => {
  const p = pick(rand, ps), base = wholeBase(rand, p, most);
  return { text: `${p}% of ${base}`, answer: (p * base) / 100 };
};
const FRACTIONS = [
  { glyph: '½', top: 1, bottom: 2 }, { glyph: '⅓', top: 1, bottom: 3 }, { glyph: '¼', top: 1, bottom: 4 },
  { glyph: '⅕', top: 1, bottom: 5 }, { glyph: '⅒', top: 1, bottom: 10 }, { glyph: '⅔', top: 2, bottom: 3 },
  { glyph: '¾', top: 3, bottom: 4 }, { glyph: '⅖', top: 2, bottom: 5 }, { glyph: '⅗', top: 3, bottom: 5 },
] as const;
const fractionOf = (from: number, to: number): Make => (rand) => {
  const f = FRACTIONS[int(rand, from, to)], base = f.bottom * int(rand, 2, 12);
  return { text: `${f.glyph} of ${base}`, answer: (f.top * base) / f.bottom };
};

// ── The levels ─────────────────────────────────────────────────────────────────────────────────────────────────
type Level = { name: string; make: Make };

const ADDING: Level[] = [
  { name: 'Adding 1', make: countOn(1) },
  { name: 'Adding 2', make: countOn(2) },
  { name: 'Adding 3', make: countOn(3) },
  { name: 'Adding to 5', make: addTo(5) },
  { name: 'Adding to 10', make: addTo(10) },
  { name: 'Making 10', make: (rand) => { const a = int(rand, 0, 10); return { text: `${a} + ? = 10`, answer: 10 - a }; } },
  { name: 'Adding to 15', make: addTo(15, 2) },
  { name: 'Adding to 20', make: addTo(20, 3) },
  { name: 'Adding three numbers', make: (rand) => { const a = int(rand, 1, 6), b = int(rand, 1, 6), c = int(rand, 1, 6); return { text: `${a} + ${b} + ${c}`, answer: a + b + c }; } },
  { name: 'Adding tens', make: (rand) => { const a = int(rand, 1, 8); return plus(a * 10, int(rand, 1, 9 - a) * 10); } },
];

const TAKING_AWAY: Level[] = [
  { name: 'Taking away 1', make: countBack(1) },
  { name: 'Taking away 2', make: countBack(2) },
  { name: 'Taking away within 5', make: takeWithin(5) },
  { name: 'Taking away within 10', make: takeWithin(10) },
  { name: 'Missing numbers to 10', make: missingTake(10) },
  { name: 'Taking away within 15', make: takeWithin(15, 2) },
  { name: 'Taking away within 20', make: takeWithin(20, 3) },
  { name: 'Adding and taking away to 20', make: either(addTo(20, 2), takeWithin(20, 2)) },
  { name: 'Taking away tens', make: (rand) => { const a = int(rand, 2, 9); return minus(a * 10, int(rand, 1, a) * 10); } },
  { name: 'Missing numbers to 20', make: either(missingAdd(20), missingTake(20)) },
];

const BIGGER: Level[] = [
  { name: 'Two digits plus one', make: addDigits(2, 1, false) },
  { name: 'Two digits plus one, carrying', make: addDigits(2, 1, true) },
  { name: 'Two digits take away one', make: takeDigits(2, 1, false) },
  { name: 'Two digits take away one, borrowing', make: takeDigits(2, 1, true) },
  { name: 'Two digits plus two', make: addDigits(2, 2, false) },
  { name: 'Two digits plus two, carrying', make: addDigits(2, 2, true) },
  { name: 'Two digits take away two', make: takeDigits(2, 2, false) },
  { name: 'Two digits take away two, borrowing', make: takeDigits(2, 2, true) },
  { name: 'Adding three two-digit numbers', make: (rand) => { const a = int(rand, 10, 60), b = int(rand, 10, 60), c = int(rand, 10, 60); return { text: `${a} + ${b} + ${c}`, answer: a + b + c }; } },
  { name: 'Two-digit mix', make: either(addDigits(2, 2), takeDigits(2, 2)) },
];

const TABLES: Level[] = [
  { name: 'Times 2', make: table([2]) },
  { name: 'Times 10', make: table([10]) },
  { name: 'Times 5', make: table([5]) },
  { name: 'Times 3', make: table([3]) },
  { name: 'Times 4', make: table([4]) },
  { name: 'Times 2, 3, 4, 5 and 10', make: table([2, 3, 4, 5, 10]) },
  { name: 'Times 6', make: table([6]) },
  { name: 'Times 7', make: table([7]) },
  { name: 'Times 8 and 9', make: table([8, 9]) },
  { name: 'Every table to 12', make: table([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], 12) },
];

const DIVIDING: Level[] = [
  { name: 'Dividing by 2', make: divideBy([2], 12) },
  { name: 'Dividing by 5 and 10', make: divideBy([5, 10], 12) },
  { name: 'Dividing by 3 and 4', make: divideBy([3, 4], 12) },
  { name: 'Dividing by 6 and 7', make: divideBy([6, 7], 12) },
  { name: 'Dividing by 8 and 9', make: divideBy([8, 9], 12) },
  { name: 'Dividing to 12', make: divideBy([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], 12) },
  { name: 'Missing factors', make: (rand) => { const a = int(rand, 2, 12), b = int(rand, 2, 12); return { text: `? ${TIMES} ${a} = ${a * b}`, answer: b }; } },
  { name: 'Times and divide', make: either(table([3, 4, 6, 7, 8, 9, 11, 12], 12), divideBy([3, 4, 6, 7, 8, 9, 11, 12], 12)) },
  { name: 'Times 10 and 100', make: (rand) => times(int(rand, 2, 99), pick(rand, [10, 100])) },
  { name: 'Dividing by 10 and 100', make: (rand) => shared(pick(rand, [10, 100]), int(rand, 2, 99)) },
];

const BIG_NUMBERS: Level[] = [
  { name: 'Three-digit adding', make: addDigits(3, 3) },
  { name: 'Three-digit taking away', make: takeDigits(3, 3) },
  { name: 'Four-digit adding', make: addDigits(4, 4) },
  { name: 'Four-digit taking away', make: takeDigits(4, 4) },
  { name: 'Two digits times one', make: (rand) => times(int(rand, 11, 99), int(rand, 2, 9)) },
  { name: 'Three digits times one', make: (rand) => times(int(rand, 101, 999), int(rand, 2, 9)) },
  { name: 'Two digits times two', make: (rand) => times(int(rand, 11, 99), int(rand, 11, 99)) },
  { name: 'Three digits divided by one', make: (rand) => { const d = int(rand, 2, 9); return shared(d, int(rand, Math.ceil(100 / d), Math.floor(999 / d))); } },
  { name: 'Four digits divided by one', make: (rand) => { const d = int(rand, 2, 9); return shared(d, int(rand, Math.ceil(1000 / d), Math.floor(9999 / d))); } },
  { name: 'Dividing by two digits', make: (rand) => { const d = int(rand, 11, 30); return shared(d, int(rand, 5, Math.floor(999 / d))); } },
];

const ORDER_AND_NEGATIVES: Level[] = [
  { name: 'Times before plus', make: (rand) => { const a = int(rand, 2, 20), b = int(rand, 2, 9), c = int(rand, 2, 9); return { text: `${a} + ${b} ${TIMES} ${c}`, answer: a + b * c }; } },
  { name: 'Times before take away', make: (rand) => { const a = int(rand, 2, 12), b = int(rand, 2, 12), c = int(rand, 1, a * b); return { text: `${a} ${TIMES} ${b} ${MINUS} ${c}`, answer: a * b - c }; } },
  { name: 'Brackets first', make: (rand) => { const a = int(rand, 2, 15), b = int(rand, 2, 15), c = int(rand, 2, 9); return { text: `(${a} + ${b}) ${TIMES} ${c}`, answer: (a + b) * c }; } },
  { name: 'Two times, then add', make: (rand) => { const a = int(rand, 2, 9), b = int(rand, 2, 9), c = int(rand, 2, 9), d = int(rand, 2, 9); return { text: `${a} ${TIMES} ${b} + ${c} ${TIMES} ${d}`, answer: a * b + c * d }; } },
  { name: 'Brackets, times, take away', make: (rand) => { const a = int(rand, 2, 15), b = int(rand, 2, 15), c = int(rand, 2, 9), d = int(rand, 1, (a + b) * c); return { text: `(${a} + ${b}) ${TIMES} ${c} ${MINUS} ${d}`, answer: (a + b) * c - d }; } },
  { name: 'Going below zero', make: (rand) => { const a = int(rand, 0, 10), b = int(rand, a + 1, a + 12); return minus(a, b); } },
  { name: 'Adding negatives', make: (rand) => { const a = int(rand, -15, 15), b = -int(rand, 1, 15); return rand() < 0.5 ? { text: `${n(a)} + ${n(b)}`, answer: a + b } : { text: `${n(b)} + ${n(a)}`, answer: a + b }; } },
  { name: 'Taking away negatives', make: (rand) => { const a = int(rand, -15, 15), b = -int(rand, 1, 15); return { text: `${n(a)} ${MINUS} ${n(b)}`, answer: a - b }; } },
  { name: 'Times with negatives', make: (rand) => { const a = int(rand, 2, 12) * pick(rand, [1, -1]), b = -int(rand, 2, 12); return { text: `${n(a)} ${TIMES} ${n(b)}`, answer: a * b }; } },
  { name: 'Dividing with negatives', make: (rand) => { const d = int(rand, 2, 12) * pick(rand, [1, -1]), q = int(rand, 2, 12) * pick(rand, [1, -1]); return { text: `${n(d * q)} ${DIVIDE} ${n(d)}`, answer: q }; } },
];

const POWERS: Level[] = [
  { name: 'Squares to 12', make: (rand) => { const a = int(rand, 2, 12); return { text: power(a, 2), answer: a * a }; } },
  { name: 'Squares to 20', make: (rand) => { const a = int(rand, 11, 20); return { text: power(a, 2), answer: a * a }; } },
  { name: 'Square roots', make: (rand) => { const a = int(rand, 2, 20); return { text: `√${a * a}`, answer: a }; } },
  { name: 'Cubes', make: (rand) => { const a = int(rand, 2, 10); return { text: power(a, 3), answer: a ** 3 }; } },
  { name: 'Powers of 2 and 10', make: (rand) => { if (rand() < 0.6) { const e = int(rand, 2, 10); return { text: power(2, e), answer: 2 ** e }; } const e = int(rand, 2, 5); return { text: power(10, e), answer: 10 ** e }; } },
  { name: 'Highest common factor', make: (rand) => {
    for (;;) { const g = int(rand, 2, 12), x = int(rand, 2, 9), y = int(rand, 2, 9); if (x !== y && gcd(x, y) === 1) return { text: `Highest common factor of ${g * x} and ${g * y}`, answer: g }; }
  } },
  { name: 'Lowest common multiple', make: (rand) => {
    for (;;) { const a = int(rand, 2, 12), b = int(rand, 2, 15); if (a !== b && a % b !== 0 && b % a !== 0) return { text: `Lowest common multiple of ${a} and ${b}`, answer: (a * b) / gcd(a, b) }; }
  } },
  { name: 'Roots and squares', make: (rand) => { const a = int(rand, 2, 12), b = int(rand, 2, 9); return rand() < 0.5 ? { text: `√${a * a} + ${power(b, 2)}`, answer: a + b * b } : { text: `${power(b, 2)} ${MINUS} √${a * a}`, answer: b * b - a }; } },
  { name: 'Averages', make: (rand) => {
    const count = pick(rand, [3, 4]), xs = Array.from({ length: count }, () => int(rand, 1, 30));
    xs[count - 1] += (count - (xs.reduce((s, x) => s + x, 0) % count)) % count;
    return { text: `Average of ${xs.slice(0, -1).join(', ')} and ${xs[count - 1]}`, answer: xs.reduce((s, x) => s + x, 0) / count };
  } },
  { name: 'Powers first', make: (rand) => { const a = int(rand, 2, 9), b = int(rand, 2, 6), c = int(rand, 1, 20); return { text: `${a} ${TIMES} ${power(b, 2)} + ${c}`, answer: a * b * b + c }; } },
];

const FRACTIONS_AND_PERCENT: Level[] = [
  { name: 'Halves', make: fractionOf(0, 0) },
  { name: 'Thirds, quarters, fifths and tenths', make: fractionOf(1, 4) },
  { name: 'Fractions of numbers', make: fractionOf(5, 8) },
  { name: '10% of', make: percentOf([10]) },
  { name: '25%, 50% and 75% of', make: percentOf([25, 50, 75]) },
  { name: 'Any % of', make: percentOf([5, 15, 20, 30, 35, 40, 45, 60, 70, 80, 90], 6) },
  { name: 'Percent more', make: (rand) => { const p = pick(rand, [10, 20, 25, 50]), base = wholeBase(rand, p, 10); return { text: `${p}% more than ${base}`, answer: base + (p * base) / 100 }; } },
  { name: 'Percent off', make: (rand) => { const p = pick(rand, [10, 20, 25, 50, 75]), base = wholeBase(rand, p, 10); return { text: `${p}% off ${base}`, answer: base - (p * base) / 100 }; } },
  { name: 'Tips', make: (rand) => { const p = pick(rand, [10, 15, 18, 20, 25]), base = wholeBase(rand, p, 6); return { text: `${p}% tip on ${base}`, answer: (p * base) / 100 }; } },
  { name: 'Fraction and percent mix', make: (rand) => pick(rand, [fractionOf(0, 8), percentOf([10, 20, 25, 50, 75]), (r: Rand) => FRACTIONS_AND_PERCENT[int(r, 6, 8)].make(r)])(rand) },
];

const ALGEBRA: Level[] = [
  { name: 'x plus a number', make: (rand) => { const x = int(rand, 1, 20), a = int(rand, 1, 20); return { text: `x + ${a} = ${x + a}`, answer: x }; } },
  { name: 'x take away a number', make: (rand) => { const x = int(rand, 5, 30), a = int(rand, 1, x); return { text: `x ${MINUS} ${a} = ${x - a}`, answer: x }; } },
  { name: 'A number times x', make: (rand) => { const a = int(rand, 2, 12), x = int(rand, 2, 12); return { text: `${a}x = ${a * x}`, answer: x }; } },
  { name: 'x divided', make: (rand) => { const a = int(rand, 2, 12), b = int(rand, 2, 12); return { text: `x ${DIVIDE} ${a} = ${b}`, answer: a * b }; } },
  { name: 'Two-step equations', make: (rand) => { const a = int(rand, 2, 9), x = int(rand, 1, 12), b = int(rand, 1, 30); return { text: `${a}x + ${b} = ${a * x + b}`, answer: x }; } },
  { name: 'Two-step, take away', make: (rand) => { const a = int(rand, 2, 9), x = int(rand, 2, 12), b = int(rand, 1, a * x); return { text: `${a}x ${MINUS} ${b} = ${a * x - b}`, answer: x }; } },
  { name: 'Brackets in equations', make: (rand) => { const a = int(rand, 2, 9), x = int(rand, 1, 12), b = int(rand, 1, 10); return { text: `${a}(x + ${b}) = ${a * (x + b)}`, answer: x }; } },
  { name: 'x on both sides', make: (rand) => {
    const c = int(rand, 1, 6), a = c + int(rand, 1, 5), x = int(rand, 1, 12), b = int(rand, 1, 20), d = (a - c) * x + b;
    return { text: `${a}x + ${b} = ${c}x + ${d}`, answer: x };
  } },
  { name: 'Negative answers', make: (rand) => {
    const a = int(rand, 2, 9), x = -int(rand, 1, 12), b = int(rand, 1, 30), c = a * x + b;
    return { text: `${a}x + ${b} = ${c < 0 ? `${MINUS}${-c}` : c}`, answer: x };
  } },
];

const BLOCK_LEVELS = [ADDING, TAKING_AWAY, BIGGER, TABLES, DIVIDING, BIG_NUMBERS, ORDER_AND_NEGATIVES, POWERS, FRACTIONS_AND_PERCENT, ALGEBRA];
const WRITTEN: Level[] = BLOCK_LEVELS.flat();
// The last: anything from the second half.
const FINAL_FROM = 50;
WRITTEN.push({ name: 'The big cheese', make: (rand) => WRITTEN[int(rand, FINAL_FROM, WRITTEN.length - 1)].make(rand) });

export const LEVEL_COUNT = WRITTEN.length;

/** The ten blocks of ten, for the level picker: a name and the levels in it (from 1). */
export const BLOCKS: { name: string; first: number; last: number }[] = [
  'Adding', 'Taking away', 'Two-digit numbers', 'Times tables', 'Dividing', 'Big numbers',
  'Order and negatives', 'Powers and factors', 'Fractions and percentages', 'Algebra',
].map((name, i) => ({ name, first: i * 10 + 1, last: i * 10 + 10 }));

/** Level `n` (1 to `LEVEL_COUNT`): its name and how it makes a problem. */
export function levelInfo(n: number): Level {
  return WRITTEN[Math.min(Math.max(n, 1), LEVEL_COUNT) - 1];
}

/** A level's set: `PER_LEVEL` problems, none the same as the one before it. */
export function makeSet(n: number, rand: Rand = Math.random): Problem[] {
  const { make } = levelInfo(n);
  const set: Problem[] = [];
  for (let tries = 0; set.length < PER_LEVEL && tries < PER_LEVEL * 20; tries++) {
    const p = make(rand);
    if (set.length && set[set.length - 1].text === p.text) continue;
    set.push(p);
  }
  return set;
}

/** Whether a level's set can have a negative answer, for the keypad's minus key. */
export const hasNegatives = (set: Problem[]) => set.some((p) => p.answer < 0);
