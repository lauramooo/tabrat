// One change each against the shipped scanner (run.mjs's `baseline`), so a result says what that change bought.

import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { b64, callClaude, extractJson, isReceiptSane, measureTilt, prepared, readWithRetry, rotated, SYSTEM_PROMPT, FIRST_MODEL } from './run.mjs';
import * as v2 from '../../supabase/functions/read-receipt/receipt.ts';
import { receiptRows } from '../../src/utils/receiptLayout.ts';

const WORK = join(dirname(fileURLToPath(import.meta.url)), 'work');

// -- On-device text reading ------------------------------------------------------------------------

/** Apple's text reader on the full-size photo: every piece of text with the corners of its box. */
function readText(path) {
  return JSON.parse(execFileSync(join(WORK, 'ocr'), [path], { encoding: 'utf8', maxBuffer: 1 << 26 }));
}

/** The rows the app itself would work out (src/utils/receiptLayout.ts — imported, not copied). */
export const layout = (ocr) => receiptRows(ocr);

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
  // The reader knows which way the print runs, so a photo on its side (or upside down) is turned upright too.
  const level = Math.abs(dev.page.tilt) >= 1 ? rotated(sent, -dev.page.tilt, `${c.id}-v2-rows-level`) : sent;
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
