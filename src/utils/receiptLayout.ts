// The receipt as rows of text, worked out from where each piece of print sits.
//
// The phone's own text reader (modules/receipt-text) gives every piece of text with the corners of
// its box. This turns those into the rows that were printed, so that an amount ends up on the same
// row as the words it was printed beside however the paper was held — and reports the photo's tilt,
// measured from the print's own baselines rather than guessed. The rows go to the scan function
// with the photo. Pure arithmetic: the scan test set (tools/scan-eval) runs this very file.

export type TextPiece = { text: string; tl: number[]; tr: number[]; bl: number[]; br: number[] };
export type TextPage = { width: number; height: number; pieces: TextPiece[] };
export type ReceiptRows = { /** Degrees the print slopes, clockwise positive: turn the photo by the opposite to level it. */ tilt: number; /** One printed row per line, each piece as "[left–right] text". */ text: string; rows: number; fit: number };

const median = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] ?? 0;
type Placed = { text: string; w: number; h: number; angle: number; lx: number; ly: number; rx: number; ry: number; x0: number; x1: number; cx: number; cy: number; rest: number; y: number };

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
function layoutWith(ocr: TextPage, minLong: number): ReceiptRows {
  const pieces: Placed[] = ocr.pieces.map((p) => {
    const w = Math.hypot(p.br[0] - p.bl[0], p.br[1] - p.bl[1]);
    const h = Math.hypot(p.tl[0] - p.bl[0], p.tl[1] - p.bl[1]);
    return { text: p.text, w, h, angle: Math.atan2(p.br[1] - p.bl[1], p.br[0] - p.bl[0]),
      lx: (p.tl[0] + p.bl[0]) / 2, ly: (p.tl[1] + p.bl[1]) / 2, rx: (p.tr[0] + p.br[0]) / 2, ry: (p.tr[1] + p.br[1]) / 2,
      x0: 0, x1: 0, cx: 0, cy: 0, rest: 0, y: 0 };
  });
  if (!pieces.length) return { rows: 0, tilt: 0, text: '', fit: 0 };
  const long = pieces.filter((p) => p.w > minLong * p.h);
  const sure = long.length >= 3 ? long : pieces;
  const tilt = median(sure.map((p) => p.angle));
  const cos = Math.cos(-tilt), sin = Math.sin(-tilt);
  const turn = (x: number, y: number) => [x * cos - y * sin, x * sin + y * cos];
  for (const p of pieces) {
    const [lx, ly] = turn(p.lx, p.ly), [rx, ry] = turn(p.rx, p.ry);
    p.x0 = lx; p.x1 = rx; p.cx = (lx + rx) / 2; p.cy = (ly + ry) / 2;
    p.rest = Math.atan2(Math.sin(p.angle - tilt), Math.cos(p.angle - tilt)); // slope left after the overall turn
  }
  const left = Math.min(...pieces.map((p) => p.x0)), right = Math.max(...pieces.map((p) => p.x1));
  const mid = (left + right) / 2;

  // The slope left over, as a plane across the page: rest = a + b·x + c·y, least squares, one pass to drop strays.
  let slope = (_x: number, _y: number) => 0;
  let fitFrom = sure.filter((p) => Math.abs(p.rest) < 0.35);
  for (let pass = 0; pass < 2 && fitFrom.length >= 6; pass++) {
    const S = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], T = [0, 0, 0];
    for (const p of fitFrom) {
      const v = [1, (p.cx - mid) / 1000, p.cy / 1000];
      for (let i = 0; i < 3; i++) { T[i] += v[i] * p.rest * p.w; for (let j = 0; j < 3; j++) S[i][j] += v[i] * v[j] * p.w; }
    }
    const k = solve3(S, T);
    if (!k) break;
    slope = (x: number, y: number) => k[0] + k[1] * ((x - mid) / 1000) + k[2] * (y / 1000);
    const miss = (p: Placed) => Math.abs(p.rest - slope(p.cx, p.cy));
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
  const rows: { y: number; h: number; pieces: Placed[] }[] = [];
  for (const p of [...pieces].sort((a, b) => a.y - b.y)) {
    const row = rows[rows.length - 1];
    if (row && Math.abs(p.y - row.y) < 0.5 * Math.min(p.h, row.h)) { row.pieces.push(p); row.y = row.pieces.reduce((s, q) => s + q.y, 0) / row.pieces.length; row.h = Math.min(row.h, p.h); }
    else rows.push({ y: p.y, h: p.h, pieces: [p] });
  }
  const pct = (x: number) => Math.round(((x - left) / Math.max(1, right - left)) * 100);
  const text = rows.map((r, i) => {
    const cells = r.pieces.sort((a, b) => a.x0 - b.x0).map((p) => `[${String(pct(p.x0)).padStart(2)}–${String(pct(p.x1)).padStart(3)}] ${p.text}`);
    return `${String(i + 1).padStart(2, '0')}  ${cells.join('   ')}`;
  }).join('\n');
  // How well it came out: an amount sitting on a row with words is right; an amount alone on a row has lost its line.
  const amount = (p: Placed) => /^[-+$€£]?\s?\d[\d.,]*\d\s?[-A-Z*]?$/.test(p.text.trim()) && pct(p.x1) > 60;
  let paired = 0, alone = 0;
  for (const r of rows) {
    const n = r.pieces.filter(amount).length;
    if (!n) continue;
    if (r.pieces.length > n) paired += n; else alone += n;
  }
  return { rows: rows.length, tilt: (tilt * 180) / Math.PI, text, fit: paired - alone };
}

/** The rows, from whichever way of measuring the slope leaves the most amounts level with a line of words. */
export function receiptRows(ocr: TextPage): ReceiptRows {
  let best: ReceiptRows | null = null;
  for (const minLong of [5, 3.5, 2.5, Infinity]) {
    const page = layoutWith(ocr, minLong);
    if (!best || page.fit > best.fit) best = page;
  }
  return best!;
}

function solve3(S: number[][], T: number[]): number[] | null {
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
