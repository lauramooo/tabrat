#!/usr/bin/env node
// Scores the receipt scanner against receipts whose right answers are written down in truth/.
//
//   ANTHROPIC_API_KEY=… node tools/scan-eval/run.mjs --variant baseline [--set pilot] [--only r07,r01@12] [--trials 1]
//
// "baseline" is the scanner as it ships: the prompts are read straight out of
// supabase/functions/scan-receipt/index.ts and sent with the same model, effort and token limit,
// the tilt is asked for and applied the way the app does it, and a read that doesn't add up is
// retried on the stronger model. Other variants (variants.mjs) change one thing each, so a number
// here always says what that one thing bought. Every run costs real money — a few tenths of a cent
// per receipt on the first model.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..');
const WORK = join(HERE, 'work');
mkdirSync(WORK, { recursive: true });
mkdirSync(join(HERE, 'results'), { recursive: true });

const args = Object.fromEntries(process.argv.slice(2).join(' ').split('--').filter(Boolean).map((a) => {
  const [k, ...v] = a.trim().split(/\s+/); return [k, v.join(' ') || true];
}));
const KEY = process.env.ANTHROPIC_API_KEY;
if (!KEY) { console.error('Set ANTHROPIC_API_KEY.'); process.exit(1); }

// -- The shipped scanner's own prompts and settings ------------------------------------------------

const fnSource = readFileSync(join(ROOT, 'supabase/functions/scan-receipt/index.ts'), 'utf8');
const template = (name) => {
  const m = fnSource.match(new RegExp(`const ${name} = \`([\\s\\S]*?)\`;`));
  if (!m) throw new Error(`No ${name} in the scan function`);
  return new Function(`return \`${m[1]}\`;`)();
};
export const SYSTEM_PROMPT = template('SYSTEM_PROMPT');
export const TILT_PROMPT = template('TILT_PROMPT');
export const FIRST_MODEL = 'claude-haiku-5-5';
export const RETRY_MODEL = 'claude-sonnet-5-5';
export const MAX_TOKENS = 16000;
const PRICE = { 'claude-haiku-5-5': [0.10, 0.50], 'claude-sonnet-5-5': [2, 10], 'claude-opus-5-5': [4, 20] }; // $ per million tokens in / out

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** What slowed a run down that isn't the scanner: this machine's connection dropping, and the test key's rate limit. */
export const trouble = { dropped: 0, limited: 0 };

/** One Messages call, shaped like the scan function's. Returns the text, the seconds it took and what it cost. */
export async function callClaude({ model = FIRST_MODEL, system = SYSTEM_PROMPT, image, text = 'Parse this receipt.', effort = 'medium', maxTokens = MAX_TOKENS, extra = {} }) {
  const body = {
    model, max_tokens: maxTokens, output_config: { effort }, system,
    messages: [{ role: 'user', content: [
      ...(image ? [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: image } }] : []),
      { type: 'text', text },
    ] }],
    ...extra,
  };
  if (extra.output_config) body.output_config = { effort, ...extra.output_config };
  for (let attempt = 0; ; attempt++) {
    const started = Date.now();
    let res;
    try {
      res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'x-api-key': KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(90000),
      });
    } catch (e) {
      // The connection dropped or hung on this machine: not the scanner's doing, so it isn't counted against it.
      trouble.dropped++;
      if (attempt < 3) { await sleep(1500 * (attempt + 1)); continue; }
      throw e;
    }
    if ((res.status === 429 || res.status >= 500) && attempt < 5) { trouble.limited++; await sleep(2000 * 2 ** attempt); continue; }
    const data = await res.json();
    if (!res.ok) throw new Error(`${res.status} ${data?.error?.message ?? ''}`);
    const [pin, pout] = PRICE[model] ?? [0, 0];
    const u = data.usage ?? {};
    return {
      text: data.content?.find((c) => c.type === 'text')?.text ?? '',
      stop: data.stop_reason,
      secs: (Date.now() - started) / 1000,
      cost: ((u.input_tokens ?? 0) * pin + (u.output_tokens ?? 0) * pout) / 1e6,
      tokensIn: u.input_tokens ?? 0, tokensOut: u.output_tokens ?? 0,
    };
  }
}

// -- The same checks the scan function makes -------------------------------------------------------

const withinTolerance = (a, b) => Math.abs(a - b) <= Math.max(0.05, Math.abs(b) * 0.002);
export function isReceiptSane(p) {
  if (!p?.items?.length) return false;
  if (p.items.some((i) => i.price < 0)) return false;
  const itemsSum = p.items.reduce((s, i) => s + i.price, 0);
  const extraNet = (p.extraCharges ?? []).reduce((s, c) => s + (c.isDiscount ? -c.amount : c.amount), 0);
  const discounts = (p.extraCharges ?? []).reduce((s, c) => s + (c.isDiscount ? c.amount : 0), 0);
  const netOfDiscounts = !withinTolerance(itemsSum, p.subtotal ?? 0) && withinTolerance(itemsSum - discounts, p.subtotal ?? 0);
  if (!netOfDiscounts && !withinTolerance(itemsSum, p.subtotal ?? 0)) return false;
  const against = typeof p.cashTotal === 'number' ? p.cashTotal : p.total ?? 0;
  const charges = netOfDiscounts ? extraNet + discounts : extraNet;
  return withinTolerance((p.subtotal ?? 0) + (p.tax ?? 0) + (p.tip ?? 0) + charges, against);
}
export function extractJson(text) {
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}

// -- Images ----------------------------------------------------------------------------------------

const sips = (...a) => execFileSync('sips', a, { stdio: ['ignore', 'ignore', 'ignore'] });
export const b64 = (path) => readFileSync(path).toString('base64');
/** A copy turned `deg` clockwise on white, the way the app straightens a photo (and how the tilted test copies are made). */
export function rotated(path, deg, tag) {
  const out = join(WORK, `${tag}.jpg`);
  sips('-r', String(((deg % 360) + 360) % 360), '--padColor', 'FFFFFF', path, '--out', out);
  return out;
}
/** The copy the app would send: upright, its long side cut to `maxEdge`, JPEG at the app's own quality. */
export function prepared(path, tag, maxEdge = 1568, quality = 0.85) {
  const out = join(WORK, `${tag}-${maxEdge}.jpg`);
  if (!existsSync(out)) execFileSync(join(WORK, 'prep'), [path, out, String(maxEdge), String(quality)], { stdio: ['ignore', 'ignore', 'inherit'] });
  return out;
}

// -- The scanner as it ships -----------------------------------------------------------------------

export async function measureTilt(image) {
  const one = async () => {
    try {
      const r = await callClaude({ system: TILT_PROMPT, image, text: 'How many degrees clockwise?', effort: 'low', maxTokens: 4000 });
      const n = Number(extractJson(r.text)?.rotate);
      return { n: Number.isFinite(n) ? Math.max(-45, Math.min(45, n)) : null, cost: r.cost };
    } catch { return { n: null, cost: 0 }; }
  };
  const started = Date.now();
  const [a, b] = await Promise.all([one(), one()]);
  const deg = a.n === null || b.n === null || Math.abs(a.n - b.n) > 6 ? 0 : Math.round(((a.n + b.n) / 2) * 10) / 10;
  return { deg, guesses: [a.n, b.n], secs: (Date.now() - started) / 1000, cost: a.cost + b.cost };
}

/** Read then, if the sums don't reconcile, read again on the stronger model — the function's own flow. */
export async function readWithRetry(image, opts = {}) {
  const first = await callClaude({ image, ...opts });
  const parsed = extractJson(first.text);
  if (parsed && isReceiptSane(parsed)) return { parsed, secs: first.secs, cost: first.cost, retried: false };
  try {
    const retry = await callClaude({ image, ...opts, model: RETRY_MODEL });
    return { parsed: extractJson(retry.text) ?? parsed, secs: first.secs + retry.secs, cost: first.cost + retry.cost, retried: true };
  } catch { return { parsed, secs: first.secs, cost: first.cost, retried: true }; }
}

export async function baseline(c) {
  const sent = prepared(c.path, c.id);
  const tilt = await measureTilt(b64(sent));
  const abs = Math.abs(tilt.deg);
  const path = abs >= 2.5 && abs <= 30 ? rotated(sent, tilt.deg, `${c.id}-levelled`) : sent;
  const read = await readWithRetry(b64(path));
  return { parsed: read.parsed, secs: tilt.secs + read.secs, cost: tilt.cost + read.cost, notes: { tilt: tilt.deg, tiltGuesses: tilt.guesses, retried: read.retried } };
}

// -- Scoring ---------------------------------------------------------------------------------------

const cents = (n) => Math.round((Number(n) || 0) * 100);
const words = (s) => String(s ?? '').toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, ' ').split(/\s+/).filter(Boolean);
const similarity = (a, b) => {
  const A = new Set(words(a)), B = new Set(words(b));
  if (!A.size || !B.size) return 0;
  let both = 0; for (const w of A) if (B.has(w)) both++;
  return both / Math.max(A.size, B.size);
};
const priced = (list) => list.map(cents).filter((c) => c !== 0).sort((x, y) => x - y).join(',');
const pricedAddOns = (i) => priced((i.addOns ?? []).map((a) => a.price));

/**
 * How a read compares with the right answer. "dishes" is the one that matters: every dish there, at
 * its own price, and nothing charged that isn't on the bill. A free line more or less changes
 * nobody's share, so it isn't counted. A truth file can loosen a point where two readings are both
 * right: `optional` on a comped dish, `addOnsAlt` for other acceptable add-on prices, `addOnsSkip`
 * and `tipAny` on the receipt.
 */
export function score(truth, got) {
  if (!got?.items) return { dishes: false, addOns: false, sum: false, tax: false, tip: false, problems: ['no answer'] };
  const problems = [];
  const left = got.items.map((g, i) => ({ g, i, name: [g.name, ...(g.modifiers ?? []), ...(g.addOns ?? []).map((a) => a.name)].join(' ') }));
  const take = (x) => left.splice(left.findIndex((y) => y.i === x.i), 1);
  let wrongPrice = 0, wrongAddOns = 0, missing = 0, skipped = 0;
  const unmatched = [];
  const judge = (t, g) => {
    if (cents(g.price) !== cents(t.price) && !(t.optional && cents(g.price) === 0)) {
      wrongPrice++; problems.push(`${t.name}: read ${Number(g.price).toFixed(2)}, is ${t.price.toFixed(2)}`);
    }
    if (truth.addOnsSkip) return;
    const ok = [pricedAddOns(t), ...(t.addOnsAlt ?? []).map(priced)];
    if (!ok.includes(pricedAddOns(g))) {
      wrongAddOns++;
      problems.push(`${t.name} add-ons: read [${(g.addOns ?? []).map((a) => `${a.name} ${a.price}`).join('; ')}], are [${(t.addOns ?? []).map((a) => `${a.name} ${a.price}`).join('; ')}]`);
    }
  };
  for (const t of truth.items) {
    // Best match by name (its own, or one printed under it); among equally good names, one at the right price.
    let best = null;
    for (const cand of left) {
      const sim = Math.max(similarity(t.name, cand.g.name), similarity(t.name, cand.name));
      const right = cents(cand.g.price) === cents(t.price) ? 1 : 0;
      if (sim > 0 && (!best || sim > best.sim + 1e-9 || (Math.abs(sim - best.sim) < 1e-9 && right > best.right))) best = { ...cand, sim, right };
    }
    if (!best) { unmatched.push(t); continue; }
    take(best); judge(t, best.g);
  }
  // A name read in another alphabet or spelling: matched by its price alone.
  for (const t of unmatched) {
    const same = left.find((x) => cents(x.g.price) === cents(t.price));
    if (same) { take(same); judge(t, same.g); continue; }
    if (t.optional) { skipped += t.price; continue; }
    missing++; problems.push(`missing: ${t.name} ${t.price.toFixed(2)}`);
  }
  const extras = left.filter((x) => cents(x.g.price) !== 0);
  for (const x of extras) problems.push(`extra: ${x.g.name} ${Number(x.g.price).toFixed(2)}`);
  const gotSum = cents(got.items.reduce((s, i) => s + (Number(i.price) || 0), 0));
  const fullSum = cents(truth.items.reduce((s, i) => s + i.price, 0));
  const optionalSum = cents(truth.items.reduce((s, i) => s + (i.optional ? i.price : 0), 0));
  const sumOk = gotSum === fullSum || gotSum === fullSum - optionalSum;
  const taxOk = cents(got.tax) === cents(truth.tax);
  const tipOk = (truth.tipAny ?? [truth.tip]).some((t) => cents(got.tip) === cents(t));
  if (!sumOk) problems.push(`items total: read ${(gotSum / 100).toFixed(2)}, is ${(fullSum / 100).toFixed(2)}`);
  if (!taxOk) problems.push(`tax: read ${got.tax}, is ${truth.tax}`);
  if (!tipOk) problems.push(`tip: read ${got.tip}, is ${truth.tip}`);
  return { dishes: wrongPrice === 0 && missing === 0 && extras.length === 0, addOns: wrongAddOns === 0, sum: sumOk, tax: taxOk, tip: tipOk, problems };
}

// -- Cases -----------------------------------------------------------------------------------------

// The pilot's tilted copies: the same receipts turned by hand, since most photos online were taken square-on.
const TURNED = { pilot: [['r01', 12], ['r04', 12], ['r08', -8], ['r21', 20], ['r06', -15], ['r01', 90]] };

export function loadCases(set) {
  const truth = JSON.parse(readFileSync(join(HERE, 'truth', `${set}.json`), 'utf8'));
  const cases = truth.map((t) => ({ id: t.id, truth: t, path: join(HERE, 'receipts', t.file) }));
  for (const [id, deg] of TURNED[set] ?? []) {
    const t = truth.find((x) => x.id === id);
    if (!t) continue;
    const tag = `${id}@${deg}`;
    const out = join(WORK, `${tag}.jpg`);
    if (!existsSync(out)) rotated(join(HERE, 'receipts', t.file), deg, tag);
    cases.push({ id: tag, truth: t, path: out, turned: deg });
  }
  return cases;
}

async function pool(items, size, fn) {
  const out = new Array(items.length); let next = 0;
  await Promise.all(Array.from({ length: size }, async () => { while (next < items.length) { const i = next++; out[i] = await fn(items[i]); } }));
  return out;
}

async function main() {
  const set = args.set || 'pilot';
  const variantName = args.variant || 'baseline';
  const variants = { baseline, ...(existsSync(join(HERE, 'variants.mjs')) ? (await import('./variants.mjs')).default : {}) };
  const variant = variants[variantName];
  if (!variant) { console.error(`No variant "${variantName}". Have: ${Object.keys(variants).join(', ')}`); process.exit(1); }
  const only = typeof args.only === 'string' ? args.only.split(',') : null;
  const trials = Number(args.trials) || 1;
  const cases = loadCases(set).filter((c) => !only || only.includes(c.id)).flatMap((c) => Array.from({ length: trials }, (_, t) => ({ ...c, trial: t })));

  const rows = await pool(cases, Number(args.pool) || 4, async (c) => {
    try {
      const r = await variant(c);
      return { id: c.id, trial: c.trial, ...score(c.truth, r.parsed), secs: r.secs, cost: r.cost, notes: r.notes, parsed: r.parsed };
    } catch (e) {
      return { id: c.id, trial: c.trial, dishes: false, addOns: false, sum: false, tax: false, tip: false, problems: [`failed: ${e.message}`], secs: 0, cost: 0 };
    }
  });

  const yes = (b) => (b ? 'ok ' : 'NO ');
  console.log(`\n${variantName} on ${set} — ${rows.length} reads\n`);
  console.log('receipt      dishes add-ons sum  tax  tip   secs   cost    notes');
  for (const r of rows) {
    console.log(`${r.id.padEnd(12)} ${yes(r.dishes)}    ${yes(r.addOns)}     ${yes(r.sum)}  ${yes(r.tax)}  ${yes(r.tip)}  ${r.secs.toFixed(1).padStart(5)}  $${r.cost.toFixed(4)}  ${JSON.stringify(r.notes ?? {})}`);
    for (const p of r.problems) console.log(`               - ${p}`);
  }
  const n = rows.length, count = (k) => rows.filter((r) => r[k]).length;
  const secs = rows.map((r) => r.secs).sort((a, b) => a - b);
  const summary = {
    variant: variantName, set, reads: n,
    dishesRight: count('dishes'), addOnsRight: count('addOns'), sumRight: count('sum'), taxRight: count('tax'), tipRight: count('tip'),
    allRight: rows.filter((r) => r.dishes && r.addOns && r.tax && r.tip).length,
    medianSecs: secs[Math.floor(n / 2)], slowestSecs: secs[n - 1],
    costPerScan: rows.reduce((s, r) => s + r.cost, 0) / n, totalCost: rows.reduce((s, r) => s + r.cost, 0),
    connectionDrops: trouble.dropped, rateLimited: trouble.limited,
  };
  console.log('\n' + JSON.stringify(summary, null, 1));
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  writeFileSync(join(HERE, 'results', `${variantName}-${set}-${stamp}.json`), JSON.stringify({ summary, rows }, null, 1));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
