// One change each against the shipped scanner (run.mjs's `baseline`), so a result says what that change bought.

import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { b64, callClaude, extractJson, isReceiptSane, measureTilt, prepared, readWithRetry, rotated, SYSTEM_PROMPT, FIRST_MODEL } from './run.mjs';
import * as v2 from '../../supabase/functions/read-receipt/receipt.ts';

const WORK = join(dirname(fileURLToPath(import.meta.url)), 'work');
const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] ?? 0;

// -- On-device text reading ------------------------------------------------------------------------

/** Apple's text reader on the full-size photo: every piece of text with the corners of its box. */
function readText(path) {
  return JSON.parse(execFileSync(join(WORK, 'ocr'), [path], { encoding: 'utf8', maxBuffer: 1 << 26 }));
}

/**
 * The receipt as rows of text, worked out from where each piece sits rather than by eye.
 *
 * The reader reports a baseline for every piece, so the photo's tilt is measured, not guessed. A
 * photo taken at an angle doesn't tilt every line the same — lines fan out towards the near edge
 * and a curl bends them — so after the overall turn is taken out, what slope is left is fitted
 * across the page from the long pieces (short ones come back flat whatever the tilt). Each piece is
 * then followed along that slope to the middle of the receipt, and where it lands is its row: a
 * price ends up level with the words it was printed beside, however the paper was held.
 */
function layoutWith(ocr, minLong) {
  const pieces = ocr.pieces.map((p) => {
    const w = Math.hypot(p.br[0] - p.bl[0], p.br[1] - p.bl[1]);
    const h = Math.hypot(p.tl[0] - p.bl[0], p.tl[1] - p.bl[1]);
    return { text: p.text, w, h, angle: Math.atan2(p.br[1] - p.bl[1], p.br[0] - p.bl[0]),
      lx: (p.tl[0] + p.bl[0]) / 2, ly: (p.tl[1] + p.bl[1]) / 2, rx: (p.tr[0] + p.br[0]) / 2, ry: (p.tr[1] + p.br[1]) / 2 };
  });
  if (!pieces.length) return { rows: [], tilt: 0, text: '' };
  const long = pieces.filter((p) => p.w > minLong * p.h);
  const sure = long.length >= 3 ? long : pieces;
  const tilt = median(sure.map((p) => p.angle));
  const cos = Math.cos(-tilt), sin = Math.sin(-tilt);
  const turn = (x, y) => [x * cos - y * sin, x * sin + y * cos];
  for (const p of pieces) {
    const [lx, ly] = turn(p.lx, p.ly), [rx, ry] = turn(p.rx, p.ry);
    p.x0 = lx; p.x1 = rx; p.cx = (lx + rx) / 2; p.cy = (ly + ry) / 2;
    p.rest = Math.atan2(Math.sin(p.angle - tilt), Math.cos(p.angle - tilt)); // slope left after the overall turn
  }
  const left = Math.min(...pieces.map((p) => p.x0)), right = Math.max(...pieces.map((p) => p.x1));
  const mid = (left + right) / 2;

  // The slope left over, as a plane across the page: rest = a + b·x + c·y, least squares, one pass to drop strays.
  let slope = () => 0;
  let fitFrom = sure.filter((p) => Math.abs(p.rest) < 0.35);
  for (let pass = 0; pass < 2 && fitFrom.length >= 6; pass++) {
    const S = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], T = [0, 0, 0];
    for (const p of fitFrom) {
      const v = [1, (p.cx - mid) / 1000, p.cy / 1000];
      for (let i = 0; i < 3; i++) { T[i] += v[i] * p.rest * p.w; for (let j = 0; j < 3; j++) S[i][j] += v[i] * v[j] * p.w; }
    }
    const k = solve3(S, T);
    if (!k) break;
    slope = (x, y) => k[0] + k[1] * ((x - mid) / 1000) + k[2] * (y / 1000);
    const miss = (p) => Math.abs(p.rest - slope(p.cx, p.cy));
    const cut = Math.max(0.02, 2.5 * median(fitFrom.map(miss)));
    fitFrom = fitFrom.filter((p) => miss(p) <= cut);
  }
  // Follow each piece along the local slope to the middle of the receipt.
  for (const p of pieces) {
    let x = p.cx, y = p.cy;
    const steps = 8, dx = (mid - x) / steps;
    for (let i = 0; i < steps; i++) { y += Math.tan(slope(x + dx / 2, y)) * dx; x += dx; }
    p.y = y;
  }
  const rows = [];
  for (const p of [...pieces].sort((a, b) => a.y - b.y)) {
    const row = rows[rows.length - 1];
    if (row && Math.abs(p.y - row.y) < 0.5 * Math.min(p.h, row.h)) { row.pieces.push(p); row.y = row.pieces.reduce((s, q) => s + q.y, 0) / row.pieces.length; row.h = Math.min(row.h, p.h); }
    else rows.push({ y: p.y, h: p.h, pieces: [p] });
  }
  const pct = (x) => Math.round(((x - left) / Math.max(1, right - left)) * 100);
  const text = rows.map((r, i) => {
    const cells = r.pieces.sort((a, b) => a.x0 - b.x0).map((p) => `[${String(pct(p.x0)).padStart(2)}–${String(pct(p.x1)).padStart(3)}] ${p.text}`);
    return `${String(i + 1).padStart(2, '0')}  ${cells.join('   ')}`;
  }).join('\n');
  // How well it came out: an amount sitting on a row with words is right; an amount alone on a row has lost its line.
  const amount = (p) => /^[-+$€£]?\s?\d[\d.,]*\d\s?[-A-Z*]?$/.test(p.text.trim()) && pct(p.x1) > 60;
  let paired = 0, alone = 0;
  for (const r of rows) {
    const n = r.pieces.filter(amount).length;
    if (!n) continue;
    if (r.pieces.length > n) paired += n; else alone += n;
  }
  return { rows, tilt: (tilt * 180) / Math.PI, text, fit: paired - alone };
}

/** The rows, from whichever way of measuring the slope leaves the most amounts level with a line of words. */
export function layout(ocr) {
  let best = null;
  for (const minLong of [5, 3.5, 2.5, Infinity]) {
    const page = layoutWith(ocr, minLong);
    if (!best || page.fit > best.fit) best = page;
  }
  return best;
}

function solve3(S, T) {
  const m = S.map((r, i) => [...r, T[i]]);
  for (let c = 0; c < 3; c++) {
    let best = c;
    for (let r = c + 1; r < 3; r++) if (Math.abs(m[r][c]) > Math.abs(m[best][c])) best = r;
    if (Math.abs(m[best][c]) < 1e-9) return null;
    [m[c], m[best]] = [m[best], m[c]];
    for (let r = 0; r < 3; r++) if (r !== c) { const f = m[r][c] / m[c][c]; for (let k = c; k < 4; k++) m[r][k] -= f * m[c][k]; }
  }
  return [m[0][3] / m[0][0], m[1][3] / m[1][1], m[2][3] / m[2][2]];
}

const OCR_NOTE = (text) => `Parse this receipt.

The phone has already read the printed text and measured where each piece sits. Below is that reading, one printed row per line, top to bottom, after the photo's tilt was taken out. Each piece is given as [left–right] — how far across the receipt it starts and ends, 0 at the left edge and 100 at the right — then its text. Pieces on the same line were printed level with each other: a price at the right of a line belongs to the words on that same line, and a line with no price on it was printed without one.

Trust these rows for which price belongs to which line. Use the photo for what the reading can't give: handwriting, anything it misread, and how lines are indented under one another. If a digit differs between the photo and the reading, look again at the photo before choosing.

${text}`;

const TEXT_ONLY_NOTE = (text) => `Parse this receipt. There is no photo: the phone has already read the printed text and measured where each piece sits. Below is that reading, one printed row per line, top to bottom, after the photo's tilt was taken out. Each piece is given as [left–right] — how far across the receipt it starts and ends, 0 at the left edge and 100 at the right — then its text. Pieces on the same line were printed level with each other: a price at the right of a line belongs to the words on that same line, and a line with no price on it was printed without one. A piece that starts further right than the lines above it is indented under them.

${text}`;

/** The photo's text and layout from the device, and the photo turned level by the tilt that reading measured. */
function onDevice(c) {
  const full = prepared(c.path, c.id, 4032, 0.9);
  const started = Date.now();
  const ocr = readText(full);
  const page = layout(ocr);
  const secs = (Date.now() - started) / 1000;
  return { page, secs, pieces: ocr.pieces.length };
}

/** The shipped read, with the device's rows beside the photo — and no round trip to ask the model how crooked it is. */
async function ocrWithPhoto(c, opts = {}) {
  const dev = onDevice(c);
  const sent = prepared(c.path, c.id, opts.maxEdge ?? 1568);
  // sips turns clockwise; a baseline sloping down to the right (positive) needs turning back anticlockwise.
  const level = Math.abs(dev.page.tilt) >= 1 && Math.abs(dev.page.tilt) <= 45 ? rotated(sent, -dev.page.tilt, `${c.id}-ocr-level`) : sent;
  const read = await readWithRetry(b64(level), { text: OCR_NOTE(dev.page.text), ...(opts.effort ? { effort: opts.effort } : {}) });
  return { parsed: read.parsed, secs: dev.secs + read.secs, cost: read.cost, notes: { tilt: Math.round(dev.page.tilt * 10) / 10, pieces: dev.pieces, retried: read.retried } };
}

/** No photo sent at all: just the device's rows. The cheapest and quickest read there could be; blind to handwriting. */
async function ocrTextOnly(c, opts = {}) {
  const dev = onDevice(c);
  const first = await callClaude({ text: TEXT_ONLY_NOTE(dev.page.text), ...(opts.effort ? { effort: opts.effort } : {}) });
  let parsed = extractJson(first.text), secs = first.secs, cost = first.cost, retried = false;
  if (!(parsed && isReceiptSane(parsed))) {
    // What doesn't add up from the text alone is read again with the photo.
    retried = true;
    const again = await callClaude({ image: b64(prepared(c.path, c.id)), text: OCR_NOTE(dev.page.text) });
    parsed = extractJson(again.text) ?? parsed; secs += again.secs; cost += again.cost;
  }
  return { parsed, secs: dev.secs + secs, cost, notes: { tilt: Math.round(dev.page.tilt * 10) / 10, pieces: dev.pieces, retried } };
}

/** The shipped scanner with nothing changed but a sharper photo: the long side at the models' current limit, not the old 1568. */
async function sharper(c) {
  const sent = prepared(c.path, c.id, 2576);
  const read = await readWithRetry(b64(sent));
  return { parsed: read.parsed, secs: read.secs, cost: read.cost, notes: { retried: read.retried } };
}

/** The shipped read without the round trip that asks how crooked the photo is. */
async function noTilt(c) {
  const read = await readWithRetry(b64(prepared(c.path, c.id)));
  return { parsed: read.parsed, secs: read.secs, cost: read.cost, notes: { retried: read.retried } };
}


// -- The new read (supabase/functions/read-receipt/receipt.ts): the model copies, code adds and checks ---------------

const SEND_EDGE = 2576;

/** The function's own read (two first reads, the stronger model when they don't settle it), with what it cost and how long it took. */
async function readV2(image, text, opts = {}) {
  let cost = 0;
  const started = Date.now();
  const out = await v2.readTwice(async (model) => {
    const r = await callClaude({ model, system: v2.SYSTEM_PROMPT, image, text: text ?? 'Parse this receipt.', ...(opts.effort ? { effort: opts.effort } : {}) });
    cost += r.cost;
    return v2.extractJson(r.text);
  });
  return { parsed: out.receipt, secs: (Date.now() - started) / 1000, cost, retried: out.path.startsWith('retry'), why: out.path, stillOff: out.why };
}

/** The new read as an update can ship it: the photo sharper, levelled by the tilt round, which runs alongside the read rather than before it. */
async function newRead(c, opts = {}) {
  const sent = prepared(c.path, c.id, SEND_EDGE);
  const [tilt, level] = await Promise.all([measureTilt(b64(prepared(c.path, c.id))), readV2(b64(sent), null, opts)]);
  const abs = Math.abs(tilt.deg);
  if (abs < 3.5 || abs > 30) return { parsed: level.parsed, secs: Math.max(tilt.secs, level.secs), cost: tilt.cost + level.cost, notes: { tilt: tilt.deg, retried: level.retried, why: level.why, stillOff: level.stillOff } };
  // Crooked: the read that was running is dropped and the photo read again, turned level.
  const turned = await readV2(b64(rotated(sent, tilt.deg, `${c.id}-v2-level`)), null, opts);
  return { parsed: turned.parsed, secs: tilt.secs + turned.secs, cost: tilt.cost + level.cost + turned.cost, notes: { tilt: tilt.deg, retried: turned.retried, why: turned.why, stillOff: turned.stillOff } };
}

/** The new read as a build can ship it: the phone's own rows with the photo, levelled by the tilt those rows measured. One round trip. */
async function newReadWithRows(c, opts = {}) {
  const dev = onDevice(c);
  const sent = prepared(c.path, c.id, SEND_EDGE);
  const level = Math.abs(dev.page.tilt) >= 1 && Math.abs(dev.page.tilt) <= 45 ? rotated(sent, -dev.page.tilt, `${c.id}-v2-rows-level`) : sent;
  const read = await readV2(b64(level), v2.ROWS_NOTE(dev.page.text), opts);
  return { parsed: read.parsed, secs: dev.secs + read.secs, cost: read.cost, notes: { tilt: Math.round(dev.page.tilt * 10) / 10, retried: read.retried, why: read.why, stillOff: read.stillOff } };
}

export default {
  new: (c) => newRead(c),
  'new-rows': (c) => newReadWithRows(c),
  ocr: (c) => ocrWithPhoto(c),
  'ocr-low': (c) => ocrWithPhoto(c, { effort: 'low' }),
  'ocr-text': (c) => ocrTextOnly(c),
  'ocr-text-low': (c) => ocrTextOnly(c, { effort: 'low' }),
  sharper,
  'no-tilt': noTilt,
};

// `node variants.mjs layout <id-or-path>` prints the rows the device would hand over, to read by eye.
if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv[2] === 'layout') {
  const path = process.argv[3];
  const page = layout(readText(path));
  console.log(`tilt ${page.tilt.toFixed(1)}°\n${page.text}`);
}
