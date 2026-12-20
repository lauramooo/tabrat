// How a receipt is read, apart from the plumbing: what the model is asked, and what's done with its answer.
//
// The model only copies out what's printed. Everything that can be worked out is worked out here, by
// code: what each line comes to with its add-ons, whether the lines account for the printed subtotal,
// whether the totals reconcile. A model asked to add as well as read gets the reading right and the
// sum wrong (a $2.00 add-on left out of a $23.00 line), and then nothing downstream can tell.
//
// Nothing in this file touches Deno or the network, so the test set (tools/scan-eval) and the app's
// own tests (test/receipt.test.mjs) run this very file — what's measured is what's deployed.

export const FIRST_MODEL = 'claude-haiku-5-5';
export const RETRY_MODEL = 'claude-sonnet-5-5';
/** Shared with the model's thinking: too low and the thinking uses it all before any JSON is written. */
export const MAX_TOKENS = 16000;

export const SYSTEM_PROMPT = `You read a photographed receipt and copy out what is printed on it, as JSON. A program does the arithmetic afterwards and checks your reading against the printed totals, so your job is only to copy each printed amount onto the line it was printed for. Do not add amounts together, multiply by quantities or adjust anything to make it balance — an amount you worked out instead of read is the one mistake the program cannot catch.

Return only JSON in this exact shape — no markdown, no explanation:
{
  "restaurantName": "string or null",
  "receiptDate": "string or null",
  "items": [{"name": "string", "quantity": number, "price": number or null, "priceUnreadable": boolean, "modifiers": ["string"], "addOns": [{"name": "string", "price": number}]}],
  "subtotal": number or null,
  "tax": number,
  "tip": number,
  "tipLabel": "string or null",
  "extraCharges": [{"name": "string", "amount": number, "isDiscount": boolean}],
  "total": number,
  "cashTotal": number or null,
  "cardTotal": number or null,
  "cardTotalLabel": "string or null"
}

The items

"items" are the things ordered or bought, in the order printed — never the subtotal, tax, tip, gratuity, fees, discounts, payment lines or totals.
- name: the dish or product as printed, without its quantity and without the notes printed under it.
- quantity: the count printed for the line ("2 Burger", "3 x", "QTY 2"). 1 when none is printed.
- price: the one amount printed for this line, exactly as printed. When a line shows both a per-unit price and a line amount ("2 @ 3.50   7.00"), it is the line amount, 7.00. null when no amount is printed for the line.
- priceUnreadable: true only when an amount is printed for the line but cannot be seen — folded under, torn off, covered, or cut off by the edge of the photo. Leave "price" null and do not guess it or work it out; the program fills it in from the totals. Omit this for every other line.
- modifiers: what is printed under the item with no amount of its own, or with 0.00 — "with fries", "no onions", "Temp: Medium", a chosen side or flavour — each as printed, in order.
- addOns: what is printed under the item with an amount of its own — "add bacon 2.00", "Extra Egg 2.50", "SIDE Truffle Fries 3.00", "[Brisket $5.11]" — each with its name and its amount exactly as printed. Leave the item's own price as printed: do not add the add-ons into it and do not take them out of it. Some tills print the amount on the chosen option and nothing, or 0.00, on the dish ("Sodas" with no amount, then "Pepsi 3.00" under it; "Ribs 0.00", then "4 Bones 21.00"): the dish's price is then null or 0 and the option is an add-on with the amount.
Lines under an item belong to that item and never get an entry of their own in "items". Omit "modifiers" and "addOns" when an item has none.

Example. This printed fragment:
    1 Burger                 12.00
      with fries
      add bacon                2.00
    1 Sodas
      Pepsi                    3.00
    1 Salad                   9.00
is exactly these three items:
    [{"name": "Burger", "quantity": 1, "price": 12.00, "modifiers": ["with fries"], "addOns": [{"name": "add bacon", "price": 2.00}]},
     {"name": "Sodas", "quantity": 1, "price": null, "addOns": [{"name": "Pepsi", "price": 3.00}]},
     {"name": "Salad", "quantity": 1, "price": 9.00}]

Which amount belongs to which line

This is where readings go wrong, so take it slowly.
- An amount belongs to the line printed level with it. In a photo taken at an angle, or of curled paper, the amounts column sits a little higher or lower than the names — often by a whole row by the bottom of the page. Follow each line of print across at the slant the print itself runs at, not straight across the photo.
- A line that starts with a quantity ("1 Infusion", "3 Lomo Saltado") is its own item even when no amount seems to sit beside it; its amount is the one that looks as if it belongs to the row just above or below. The exception is a continuation line, below.
- Some tills run an item over several lines, each ending in a comma — the name, then lines like "1 add x fried chicken d," — and print its one amount level with the last of those lines. "2 Spicy Rigatoni Vodka," / "1 add x fried chicken d," / "1 add x fried chicken d    65.80" / "1 Margherita Flatbread    13.95" is Rigatoni (quantity 2, price 65.80, the two "add x" lines as modifiers) and Flatbread at 13.95. A continuation line is never an item, and an amount beside one belongs to the item it continues.
- Count before you answer: the amounts in the items part of the receipt, top to bottom, against the lines you gave them to. Each printed amount is used exactly once; none is used twice and none is left over. If the count is off, or the same dish ordered twice came out at two different prices each, you have slid the column a row somewhere — go back to where the names and the amounts first stop lining up.
- Many receipts print things with no amount at all (an included side, a free refill). Those stay at null; never borrow a neighbouring line's amount for them.
- Free water — tap water, a jug or carafe, anything with no amount or 0.00 — is left out of "items" entirely. Water that was charged for is an ordinary item.
- A faded, blurred or creased digit is best told by comparing it with the same digits elsewhere in the column, where they are clear.

The rest of the receipt

- restaurantName: the business name printed on the receipt. null if not visible.
- receiptDate: the date printed, in a readable form such as "Jun 18, 2026". null if absent.
- subtotal: the subtotal amount as printed, whatever the till has counted into it. null when the receipt prints none — do not work one out.
- tax: the tax charged on top of the prices; several tax lines (state and local) are summed. 0 when none is charged, and 0 when the receipt only reports tax that is already inside the prices (a VAT breakdown under the total).
- extraCharges: every other named amount that changes the total — service charge, delivery fee, card surcharge, bag fee — with its printed name and amount. A discount, coupon or comp goes here too, with "isDiscount": true and the amount as a positive number. Empty array if there are none.
- tip: only a tip the customer wrote in or chose. A gratuity or service charge the restaurant has already printed into the total — "Gratuity (18.00%)", "Service charge", "Svc chg", "Auto grat", "Large party", "Propina", "Servicio", "Pourboire", "Trinkgeld" — is not the tip: it goes in "extraCharges" with its printed name, and "tip" stays 0. Suggested tip amounts printed for the customer to pick from are not charged; ignore them.
- tipLabel: the words printed beside the amount you put in "tip". null when tip is 0.
- total: the final amount charged, as printed. A tip written in by hand after it was printed is not added to it.
- cashTotal, cardTotal, cardTotalLabel: only for a receipt that prints two final totals, a lower one for cash and a higher one for card ("Total (Cash)" and "Total (Non-Cash)", "Credit", "Card Price"). Give the lower as "cashTotal", the higher as "cardTotal", the receipt's wording for the higher one as "cardTotalLabel", and set "total" to the cash amount. Otherwise all three are null. The difference between the two is never an item or a charge.
- Every amount is a number, without a currency symbol.`;

/** Asked alongside the read: how far the photo must be turned for its print to run level. */
export const TILT_PROMPT = `You measure how crooked a photographed receipt is. Look at the printed lines of text. Return ONLY JSON: {"rotate": number}, where "rotate" is the number of degrees, from -45 to 45, the photo must be turned CLOCKWISE (negative = counter-clockwise) so the printed text lines run perfectly horizontal. 0 if already level. Judge by the text lines, not by the edges of the paper or the table.`;

/** What's said with the photo when the phone has already read the print and worked out its rows (builds that can). */
export const ROWS_NOTE = (rows: string) => `Parse this receipt.

The phone has already read the printed text and measured where each piece sits. Below is that reading, one printed row per line, top to bottom, after the photo's tilt was taken out. Each piece is given as [left–right] — how far across the receipt it starts and ends, 0 at the left edge and 100 at the right — then its text. Pieces on the same line were printed level with each other, so an amount at the right of a line belongs to the words on that line.

Use these rows for which amount belongs to which line, and for what sits under what: a line that starts further right than the item lines around it (its first number is a few points larger than theirs) was printed indented under the item above it — a note or an add-on of that item, not an item of its own, even when it carries a large amount. That is only about amounts that add to the bill: an indented line that takes money off (a comp, a discount, a void — a negative amount) is still a discount, handled exactly as it would be without these rows, never an add-on. The rows change where things sit, not what they are: everything you were told about notes and add-ons still holds, so an option printed with its own charge is still an add-on with that price even when the reading shows it inside a longer note ("No pickle, Add bacon ($1.50)" is the note "No pickle" and the add-on Add bacon at 1.50). Use the photo for what the reading can't give: handwriting, and anything it misread. Two cautions. The reading sometimes gets a digit wrong where the print is faint — if a digit differs between the photo and the reading, look again at the photo before choosing. And where the paper is curled the rows can come out a line apart: an amount alone on a row next to an item with none beside it means those two belong together, so pair the column in order there rather than leaving the amount over.

${rows}`;

export type Reading = {
  restaurantName?: string | null;
  receiptDate?: string | null;
  items: { name: string; price: number; quantity: number; modifiers?: string[]; addOns?: { name: string; price: number }[] }[];
  subtotal: number;
  tax: number;
  tip: number;
  tipLabel?: string | null;
  extraCharges: { name: string; amount: number; isDiscount?: boolean }[];
  total: number;
  cashTotal?: number | null;
  cardTotal?: number | null;
  cardTotalLabel?: string | null;
};
export type Settled = { receipt: Reading; ok: boolean; why: string | null };

const cents = (n: number) => Math.round(n * 100);
const money = (n: number) => cents(n) / 100;
const amountOf = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const cleaned = v.replace(/[^0-9.\-]/g, '');
  if (!cleaned || !/\d/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
};
const textOf = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
const near = (a: number, b: number, tolerance = 1) => Math.abs(cents(a) - cents(b)) <= tolerance;

/** The JSON in a model's reply, or null when it wrote none (or none that parses). */
export function extractJson(text: string): unknown | null {
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}

/**
 * A model's reading turned into the receipt the app is given, and whether it can be trusted.
 *
 * What a line comes to depends on the till: most print add-ons that cost extra ("add bacon 2.00"
 * under a 12.00 burger is a 14.00 line), some print what each part came to with the line's amount
 * already holding them all. The printed subtotal says which: the lines are added up both ways and
 * the one that accounts for it — to the cent — is the receipt's. A subtotal may also be printed
 * after a comp has come off, or with a fee already in it, so those are allowed for; and one line
 * whose amount can't be seen (a fold, a tear) is given what the subtotal leaves for it.
 *
 * If nothing accounts for the printed figures, a digit or a line is wrong somewhere: `ok` is false
 * and `why` says what didn't add up. The caller reads it again rather than hand over a bill that
 * doesn't match its own receipt.
 */
export function settle(raw: unknown): Settled {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const lines = list(r.items).map((i) => {
    const addOns = list(i.addOns)
      .map((a) => ({ name: textOf(a.name), price: money(amountOf(a.price) ?? 0) }))
      .filter((a) => a.name);
    const q = amountOf(i.quantity);
    const printed = amountOf(i.price);
    return {
      name: textOf(i.name) || 'Item',
      quantity: q && q > 0 ? q : 1,
      printed: money(printed ?? 0),
      hidden: i.priceUnreadable === true && !printed,
      modifiers: (Array.isArray(i.modifiers) ? i.modifiers : []).map(textOf).filter(Boolean),
      addOns,
      added: money(addOns.reduce((s, a) => s + a.price, 0)),
    };
  });
  const extraCharges = list(r.extraCharges)
    .map((c) => {
      const amount = amountOf(c.amount) ?? 0;
      // A discount is a positive amount flagged as one; one sent with a minus is the same thing.
      return { name: textOf(c.name) || 'Charge', amount: money(Math.abs(amount)), ...(c.isDiscount === true || amount < 0 ? { isDiscount: true } : {}) };
    })
    .filter((c) => c.amount > 0);
  const signed = extraCharges.map((c) => (c.isDiscount ? -c.amount : c.amount));
  const chargesNet = signed.reduce((s, n) => s + n, 0);
  const tax = money(amountOf(r.tax) ?? 0);
  const tip = money(amountOf(r.tip) ?? 0);
  const subtotalRead = amountOf(r.subtotal);
  const printedSubtotal = subtotalRead !== null && subtotalRead > 0 ? subtotalRead : null;
  const cashTotal = amountOf(r.cashTotal), cardTotal = amountOf(r.cardTotal);
  // The lines add up to the cash total on a receipt that prints both; the card one is that plus a surcharge with no line of its own.
  const against = cashTotal ?? amountOf(r.total);
  const hidden = lines.filter((l) => l.hidden);

  // What a printed subtotal may already hold besides the items: nothing; the discounts (printed
  // after a comp); or some of the charges (a card fee the till counts in). Plain readings first.
  const inSubtotal: number[] = [0];
  const discountsOff = signed.filter((n) => n < 0).reduce((s, n) => s + n, 0);
  if (discountsOff) inSubtotal.push(discountsOff);
  if (signed.length <= 8) {
    for (let mask = 1; mask < 1 << signed.length; mask++) {
      const sum = money(signed.reduce((s, n, k) => s + (mask & (1 << k) ? n : 0), 0));
      if (!inSubtotal.some((x) => near(x, sum, 0))) inSubtotal.push(sum);
    }
  }
  // Do the totals reconcile from this items sum? Tax may sit on top or already be inside the prices;
  // a tip written in by hand may come after the printed total. Returns how, or null.
  const reconcile = (sum: number): { taxInside: boolean; tipOnTop: boolean } | null => {
    if (against === null) return null;
    for (const tipOnTop of [false, true]) {
      if (tipOnTop && !tip) continue;
      const rest = (tipOnTop ? 0 : tip) + chargesNet;
      if (near(sum + tax + rest, against, 5)) return { taxInside: false, tipOnTop };
      if (!printedSubtotal && tax && near(sum + rest, against, 5)) return { taxInside: true, tipOnTop };
    }
    return null;
  };

  type Fit = { mode: 'added' | 'included'; sum: number; fill: number; totals: { taxInside: boolean; tipOnTop: boolean } | null };
  const sumFor = (mode: 'added' | 'included') => money(lines.reduce((s, l) => s + l.printed + (mode === 'added' ? l.added : 0), 0));
  const modes: ('added' | 'included')[] = sumFor('added') === sumFor('included') ? ['added'] : ['added', 'included'];
  let fit: Fit | null = null;
  search: for (const mode of modes) {
    const sum = sumFor(mode);
    if (printedSubtotal === null) {
      const totals = reconcile(sum);
      if (totals) { fit = { mode, sum, fill: 0, totals }; break search; }
      continue;
    }
    for (const held of inSubtotal) {
      if (near(printedSubtotal - held, sum)) { fit = { mode, sum, fill: 0, totals: null }; break search; }
    }
  }
  // One line with its amount hidden takes what the subtotal leaves — but only when there's a single
  // way that works out. If the add-ons could be read either way and both leave room, it's a guess, and isn't made.
  if (!fit && hidden.length === 1 && printedSubtotal !== null) {
    const ways: Fit[] = [];
    for (const mode of modes) {
      // Only the plain readings of the subtotal: a guess isn't stacked on a guess.
      for (const held of inSubtotal.slice(0, discountsOff ? 2 : 1)) {
        const gap = money(printedSubtotal - held - sumFor(mode));
        if (gap > 0.005) { ways.push({ mode, sum: money(sumFor(mode) + gap), fill: gap, totals: null }); break; }
      }
    }
    if (ways.length === 1) fit = ways[0];
  }

  let why: string | null = null;
  let mode: 'added' | 'included' = fit?.mode ?? 'added';
  if (!lines.length) why = 'no items were read';
  else if (lines.some((l) => l.printed < 0)) why = 'an item has a negative price';
  else if (!fit) {
    const [added, included] = [sumFor('added'), sumFor('included')];
    const target = printedSubtotal !== null ? `the printed subtotal is ${printedSubtotal.toFixed(2)}` : `the printed total is ${(against ?? 0).toFixed(2)}`;
    why = `the items add up to ${added.toFixed(2)}${included !== added ? ` (${included.toFixed(2)} without their add-ons)` : ''}; ${target}`;
    // Shown as whichever reading comes closer, so what the user corrects is the smaller gap.
    const goal = printedSubtotal ?? (against ?? 0) - tax - tip - chargesNet;
    if (Math.abs(included - goal) < Math.abs(added - goal)) mode = 'included';
  }

  const items = lines.map((l) => ({
    name: l.name,
    quantity: l.quantity,
    price: l.hidden && fit?.fill ? fit.fill : mode === 'added' ? money(l.printed + l.added) : l.printed,
    ...(l.modifiers.length ? { modifiers: l.modifiers } : {}),
    ...(l.addOns.length ? { addOns: l.addOns } : {}),
  }));
  const itemsSum = fit?.sum ?? sumFor(mode);
  const totals = fit ? fit.totals ?? reconcile(itemsSum) : null;
  if (!why && !totals) {
    why = `the items, tax, tip and charges come to ${money(itemsSum + tax + tip + chargesNet).toFixed(2)}; the printed total is ${(against ?? 0).toFixed(2)}`;
  }
  if (!why) why = swappedPair(items);
  // Tax a receipt only reports (already inside its prices) isn't charged again.
  const taxCharged = totals?.taxInside ? 0 : tax;

  const twoTotals = cashTotal !== null && cardTotal !== null && cardTotal > cashTotal + 0.005;
  return {
    receipt: {
      restaurantName: textOf(r.restaurantName) || null,
      receiptDate: textOf(r.receiptDate) || null,
      items,
      // Once the lines are known to account for the receipt, the subtotal is simply what they come to
      // (whatever else the till printed into its own). Until then it's the printed one, so the app
      // can show that its items don't reach it.
      subtotal: money(why ? printedSubtotal ?? itemsSum : itemsSum),
      tax: taxCharged,
      tip,
      tipLabel: textOf(r.tipLabel) || null,
      extraCharges,
      total: money(totals || against === null ? itemsSum + taxCharged + tip + chargesNet : against),
      ...(twoTotals ? { cashTotal, cardTotal, cardTotalLabel: textOf(r.cardTotalLabel) || null } : {}),
    },
    ok: !why,
    why,
  };
}

/**
 * Whether two readings of the same photo say the same thing where money is concerned: the same
 * charged lines in the same order, each under (near enough) the same name, at the same amount and
 * quantity with the same add-on amounts, and the same tax, tip and total. Free lines and wording are
 * ignored — they change nobody's share.
 */
export function sameMoney(a: Reading, b: Reading): boolean {
  const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const alike = (x: string, y: string) => {
    const p = plain(x), q = plain(y);
    if (p === q || p.includes(q) || q.includes(p)) return true;
    const A = new Set(p.split(' ')), B = new Set(q.split(' '));
    let both = 0; for (const w of A) if (B.has(w)) both++;
    return both / Math.max(A.size, B.size) >= 0.5;
  };
  const charged = (r: Reading) => r.items.filter((i) => Math.abs(i.price) > 0.005);
  const adds = (i: Reading['items'][number]) => (i.addOns ?? []).map((x) => cents(x.price)).filter(Boolean).sort((m, n) => m - n).join(',');
  const A = charged(a), B = charged(b);
  if (A.length !== B.length) return false;
  for (let k = 0; k < A.length; k++) {
    if (cents(A[k].price) !== cents(B[k].price) || A[k].quantity !== B[k].quantity || adds(A[k]) !== adds(B[k]) || !alike(A[k].name, B[k].name)) return false;
  }
  return cents(a.tax) === cents(b.tax) && cents(a.tip) === cents(b.tip) && cents(a.total) === cents(b.total);
}

/** `why` when every reading adds up but no two agree on which amount goes with which line. */
export const DISAGREE = 'the readings of this receipt disagree about which amount belongs to which line';

export type ReadOutcome = Settled & { /** How the answer was reached, for the logs and the test set. */ path: 'agreed' | 'one' | 'retry' | 'retry-unsettled' };

/**
 * The whole read, given a way to ask a model for its reading: two independent first reads at once,
 * and the stronger model when they don't settle it.
 *
 * One read that adds up can still be wrong — amounts slid a row against their names add up to the
 * same subtotal. Two reads that slid the same way are far rarer, so the answer is trusted when both
 * add up and say the same thing about the money. Disagreement, or neither adding up, goes to the
 * stronger model. `ask(model, which)` returns the model's JSON (or null); `which` is 0 for the read
 * whose progress is shown.
 */
export async function readTwice(
  ask: (model: string, which: number) => Promise<unknown>,
  hooks: { retry?: () => void; stopped?: () => Promise<boolean> } = {},
): Promise<ReadOutcome> {
  const attempt = async (model: string, which: number): Promise<Settled | null> => {
    try { return settle(await ask(model, which)); } catch { return null; }
  };
  const [a, b] = await Promise.all([attempt(FIRST_MODEL, 0), attempt(FIRST_MODEL, 1)]);
  if (a?.ok && b?.ok && sameMoney(a.receipt, b.receipt)) return { ...a, path: 'agreed' };
  // One read failed outright (a dropped connection, no JSON) and the other adds up: that's a single good read, as before.
  if (a?.ok && !b) return { ...a, path: 'one' };
  if (b?.ok && !a) return { ...b, path: 'one' };
  const best = [a, b].find((x) => x?.ok) ?? [a, b].find((x) => x?.receipt.items.length) ?? null;
  if (await hooks.stopped?.()) { if (best) return { ...best, path: 'retry-unsettled' }; throw new Error('Scan cancelled'); }
  hooks.retry?.();
  const c = await attempt(RETRY_MODEL, 0);
  if (c?.ok) {
    // Two first reads that each add up but differ, and a third that sides with neither: three answers
    // that all account for the totals, so the totals can't say which is right. The stronger model's is
    // handed over, marked as one to check by eye.
    if (a?.ok && b?.ok && !sameMoney(c.receipt, a.receipt) && !sameMoney(c.receipt, b.receipt)) {
      return { ...c, ok: false, why: DISAGREE, path: 'retry-unsettled' };
    }
    return { ...c, path: 'retry' };
  }
  // The stronger read doesn't add up either. A first read that did is the better answer; failing that, whatever has lines in it.
  if (best?.ok) return { ...best, path: 'retry-unsettled' };
  const fallback = c?.receipt.items.length ? c : best;
  if (!fallback) throw new Error("Couldn't read this receipt.");
  return { ...fallback, path: 'retry-unsettled' };
}

/**
 * Two lines of the same dish whose prices only make sense the other way round: one Lomo Saltado at
 * 72.00 and three at 27.00, where one at 24.00 and three at 72.00 is what was printed. Swapped prices
 * add up to the same subtotal, so the sums can't see it — but the same dish costing two different
 * amounts each, when exchanging the two prices would make it cost one, can't be anything else.
 */
function swappedPair(items: Reading['items']): string | null {
  const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  for (let a = 0; a < items.length; a++) {
    for (let b = a + 1; b < items.length; b++) {
      const x = items[a], y = items[b];
      if (plain(x.name) !== plain(y.name) || x.quantity === y.quantity || x.addOns?.length || y.addOns?.length) continue;
      if (x.price <= 0 || y.price <= 0) continue;
      const each = (price: number, q: number) => price / q;
      const asRead = Math.abs(each(x.price, x.quantity) - each(y.price, y.quantity));
      const exchanged = Math.abs(each(y.price, x.quantity) - each(x.price, y.quantity));
      // Read as they are, the two differ per unit by more than exchanged they would — and by more than a rounding.
      if (asRead > 0.02 && exchanged < asRead / 4) return `"${x.name}" is priced ${x.price.toFixed(2)} for ${x.quantity} and ${y.price.toFixed(2)} for ${y.quantity}: the two amounts look exchanged`;
    }
  }
  return null;
}

/** A line the model has finished writing while its reply streams in: enough to show it. */
export type StreamedItem = { name: string; price: number };

/**
 * The lines already complete in a reply that's still being written (JSON, arriving in pieces): every
 * finished object inside "items", in order, each at what it comes to with its add-ons. Free water is
 * left out, as it is from the bill.
 */
export function itemsSoFar(text: string): StreamedItem[] {
  const at = text.indexOf('"items"');
  const open = at < 0 ? -1 : text.indexOf('[', at);
  if (open < 0) return [];
  const out: StreamedItem[] = [];
  let depth = 0, start = -1, inString = false, escaped = false;
  for (let i = open + 1; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{' || ch === '[') { if (ch === '{' && depth === 0) start = i; depth++; }
    else if (ch === '}' || ch === ']') {
      if (ch === ']' && depth === 0) break;
      depth--;
      if (ch === '}' && depth === 0 && start >= 0) {
        try {
          const o = JSON.parse(text.slice(start, i + 1)) as Record<string, unknown>;
          const name = textOf(o.name);
          const price = money((amountOf(o.price) ?? 0) + list(o.addOns).reduce((s, a) => s + (amountOf(a.price) ?? 0), 0));
          if (name && !(Math.abs(price) < 0.005 && /\b(water|agua)\b/i.test(name))) {
            const q = amountOf(o.quantity) ?? 1;
            out.push({ name: q > 1 ? `${name} ×${q}` : name, price });
          }
        } catch { /* not a whole line yet */ }
        start = -1;
      }
    }
  }
  return out;
}

// THE NOTIFICATION for a scan that finished after the app was left (index.ts sends it; the wording
// and the check of the address live here so the tests cover them).

/** Only an Expo push address is ever sent to: the column is the caller's to write, and this function won't post to whatever is put there. */
export const isPushAddress = (v: unknown): v is string => typeof v === 'string' && /^Expo(nent)?PushToken\[[^\]\s]{1,200}\]$/.test(v);

/** What the notification says: the receipt is read (with its place's name when there is one), or it couldn't be. */
export function scanNotice(outcome: { receipt?: { restaurantName?: unknown } } | null): { title: string; body: string } {
  if (!outcome) return { title: "Couldn't read that receipt", body: 'Open Tab Rat to try again.' };
  const name = typeof outcome.receipt?.restaurantName === 'string' ? outcome.receipt.restaurantName.trim().slice(0, 60) : '';
  return { title: 'Your receipt is ready', body: name ? `${name} has been read. Open Tab Rat to split it.` : 'Open Tab Rat to split it.' };
}
