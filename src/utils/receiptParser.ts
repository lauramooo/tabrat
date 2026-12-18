import { fetch as expoFetch } from 'expo/fetch';
import { Platform } from 'react-native';
import type { ParsedReceipt } from '@/types';
import { fmtDate } from '@/utils/date';
import { SERVICE_CHARGE_RE } from '@/utils/calculator';

// Keep in sync with supabase/functions/scan-receipt/index.ts — that Edge Function runs in Deno
// and can't import from here, so the prompt/model/retry logic is intentionally duplicated there
// for the shared-key path. If you change one, change the other.
const SYSTEM_PROMPT = `You are a receipt OCR parser. Read the receipt image carefully and extract all data.

Return ONLY valid JSON in this exact shape — no markdown, no explanation:
{
  "restaurantName": "string or null",
  "receiptDate": "string or null",
  "items": [{"name": "string", "price": number, "quantity": number, "modifiers": ["string", ...], "addOns": [{"name": "string", "price": number}]}],
  "subtotal": number,
  "tax": number,
  "tip": number,
  "tipLabel": "string or null",
  "extraCharges": [{"name": "string", "amount": number, "isDiscount": boolean}],
  "total": number,
  "cashTotal": number or null,
  "cardTotal": number or null,
  "cardTotalLabel": "string or null"
}

Rules:
- restaurantName: the business/restaurant name printed on the receipt. null if not visible.
- receiptDate: the date on the receipt in readable format e.g. "Jun 18, 2026". null if absent.
- items: ONLY food, drink, or retail line items — never subtotal, tax, tip, gratuity, fees, discounts, or total as items.
- Never list free water as an item: tap water, a jug or carafe of water, free refills of it — anything printed with no price or $0.00 next to it. There is nothing to split, so leave it out of "items" entirely. Water that was charged for (a bottle of still or sparkling) is a normal item and belongs in the list at its printed price.
- Sub-lines and modifiers (e.g. an indented "with fries", "no onions", "add cheese +$2" printed directly under an item) belong to that item, NOT their own item — never give them their own entry in "items", not even at $0. Keep the item's "name" clean (just the dish name) and instead list each modifier as its own string in that item's "modifiers" array, in the order printed, exactly as printed. A modifier that has its own price ("Extra Egg 2.50", "SIDE Truffle Fries 3.00") is an add-on, not a note: put it in the item's "addOns" array as {"name", "price"} — its name as printed, its own price — and NOT in "modifiers". The item's "price" is still the whole line: the item's own price plus every add-on's price (so the receipt's subtotal still adds up). Keep modifier text out of "name". Empty or omitted "modifiers" and "addOns" arrays if the item has none.
  A line that starts with a quantity ("1 Infusion", "3 Lomo Saltado") is ALWAYS its own item, never a sub-line of the item above it, even when no price seems to sit beside it: on a photo taken at an angle the price column drifts a row lower than its names, so that item's price is the one that looks like it belongs to the line below. Pair names and prices by their order down the page, and never hang a price on the item above just because the line it really belongs to looks empty.
  When an item runs over several lines (its name, then indented "add x …" lines, often each ending in a comma), its one price is printed level with the LAST of those lines, not the first — so a price sitting beside an indented modifier line belongs to the item above that modifier, never to the next item below. Example: "2 Spicy Rigatoni Vodka," / "1 add x fried chicken d," / "1 add x fried chicken d    65.80" / "1 Margherita Flatbread    13.95" is Rigatoni at 65.80 (quantity 2, the add-ons inside it) and Flatbread at 13.95. A line that only repeats an add-on is never an item and never takes a price of its own.
  Before answering, add up the prices you gave the items: they must equal the printed subtotal (or equal it once a comp or discount printed above the subtotal is taken off, on a receipt that prints its subtotal after the comp). If they don't, you've slid prices against names somewhere — go back down the page, count the item lines against the prices in the column, and re-pair them until it adds up.
  Example — this printed receipt fragment:
    1 Burger                 12.00
      with fries
      add bacon                2.00
    1 Salad                   9.00
  becomes exactly this "items" array (two items, not four):
    [{"name": "Burger", "price": 14.00, "quantity": 1, "modifiers": ["with fries"], "addOns": [{"name": "add bacon", "price": 2.00}]}, {"name": "Salad", "price": 9.00, "quantity": 1}]
- Prices: each price belongs to the item on its own printed line. Many receipts print items with no price at all (free refills, an included side) — those items are $0. Never move a price from a neighboring line onto an item that has none; if you are unsure which line a price sits on, compare its vertical position to the item names closely before deciding.
- quantity: number of units for that item (e.g. 2 for "2x Burger"). Default 1 if not shown.
- price: the TOTAL price for that line, including any merged modifier price (quantity × unit price + modifiers). Read each digit carefully.
- extraCharges: any named charge on the receipt that is NOT tax and NOT tip — service charge, delivery fee, credit card surcharge, bag fee, etc. — as its own entry with its printed name and amount. Discounts/coupons also go here with isDiscount:true and a positive amount (the amount that gets subtracted). Never fold these into subtotal, tax, or items — list every one so nothing printed on the receipt goes untracked. Empty array if there are none.
- If there are multiple tax lines (e.g. state + local), sum them into one tax total.
- tip: ONLY a tip the customer fills in or chooses — a handwritten or written-in tip, or a line the customer is to complete. 0 if truly absent, never guessed. A gratuity, service charge or auto-gratuity the restaurant has ALREADY printed and added into the total — however it is worded: "Gratuity (18.00%)", "Service charge", "Service fee", "Svc chg", "Auto grat", "Large party", "Party size gratuity", "Mandatory tip", "Propina", "Servicio", "Pourboire", "Trinkgeld" — is NOT the tip: put it in "extraCharges" with its printed name and amount, and leave "tip" at 0. "Suggested tip" amounts printed for the customer to pick from are not charged either — ignore them.
- tipLabel: the exact words printed beside the tip figure you put in "tip" (e.g. "Tip"), null when tip is 0.
- subtotal: sum of all item prices after modifiers (before tax, tip, and extraCharges).
- tax: total tax amount, 0 if absent.
- total: final amount charged. When the receipt prints two final totals (see below), this is the CASH one.
- cashTotal / cardTotal / cardTotalLabel: some receipts print TWO final totals — a lower one for paying with cash and a higher one for paying by card, labelled things like "Total (Cash)" and "Total (Non-Cash)", "Credit", or "Card Price". When you see two such totals, put the lower cash figure in "cashTotal", the higher card figure in "cardTotal", and the exact wording the receipt uses for the higher one in "cardTotalLabel" (e.g. "Non-Cash", "Credit") — then set "total" to the cash figure. When only ONE final total is printed, set all three of these to null. Never invent a second total, and never put the difference between the two totals in "items" or "extraCharges" — it isn't printed as its own line.
- All monetary values must be numbers not strings. Do not include $ symbols.
- The receipt may be faded, angled, or low-contrast (thermal paper) — take extra care reading digits in that case.
- Be precise — misread prices cause incorrect splits. Double-check every number, and confirm subtotal + tax + tip + extraCharges (adding charges, subtracting discounts) equals total before responding.`;

// The first read is the cheap model, on a photo that has been straightened first (the scan-receipt
// function measures the tilt): tilted, Haiku slides the price column one row against the names; level,
// it reads them right. A read whose math doesn't add up is redone with the stronger model — not the
// older 'claude-sonnet-5', which makes the same shifted-price mistake Haiku does.
const FIRST_MODEL = 'claude-haiku-5-5';
const RETRY_MODEL = 'claude-sonnet-5-5';
const MAX_TOKENS = 16000; // shared with thinking — see the comment on output_config below

// A few cents of tolerance absorbs rounding on the receipt itself; the percentage tolerance (0.2%:
// a misread dollar on a $160 bill must fail this, 2% let it through)
// scales that for larger totals without being so loose it misses a genuinely misread price.
function withinTolerance(a: number, b: number): boolean {
  return Math.abs(a - b) <= Math.max(0.05, Math.abs(b) * 0.002);
}

// Cheap sanity check on the model's own arithmetic — catches misread digits that still produced
// valid JSON (e.g. one item's price is wrong but the shape is fine) so those can be retried with
// a stronger model instead of silently handing the user a bad split.
function isReceiptSane(parsed: ParsedReceipt): boolean {
  if (!parsed.items?.length) return false;
  // $0 lines are real on restaurant receipts (free water, refills, chips), so only a negative
  // price is a misread. Rejecting $0 sent nearly every scan to the slow retry.
  if (parsed.items.some((i) => i.price < 0)) return false;
  const itemsSum = parsed.items.reduce((s, i) => s + i.price, 0);
  const extraNet = (parsed.extraCharges ?? []).reduce((s, c) => s + (c.isDiscount ? -c.amount : c.amount), 0);
  // A receipt may print its subtotal after a comp or discount, so items less the discounts counts too.
  const discounts = (parsed.extraCharges ?? []).reduce((s, c) => s + (c.isDiscount ? c.amount : 0), 0);
  const netOfDiscounts = !withinTolerance(itemsSum, parsed.subtotal) && withinTolerance(itemsSum - discounts, parsed.subtotal);
  if (!netOfDiscounts && !withinTolerance(itemsSum, parsed.subtotal)) return false;
  if (!withinTolerance(parsed.subtotal + parsed.tax + parsed.tip + (netOfDiscounts ? extraNet + discounts : extraNet), parsed.total)) return false;
  return true;
}

export const UNREADABLE_RECEIPT = "Couldn't read this receipt. Crop closer to just the receipt, or retake the photo.";

// A water line with no money on it — "Water", "Tap water", "Jug of water", "Agua". Matched on the
// word, so a priced bottle of Aqua Panna isn't caught by name alone (the $0 test is what spares it).
// What a restaurant calls a tip it has already charged — never a bare "Tip", which is the customer's line.
// Every word for it that `isServiceCharge` knows (so the banner and the on-bill tag follow), except a bare
// "Tip" and a "Suggested tip", which are the customer's line, not a charge.
const isPrintedGratuity = (label: string) =>
  SERVICE_CHARGE_RE.test(label) && !/^\W*tips?\W*[\d.,%$ ()]*$/i.test(label) && !/suggest/i.test(label);
const FREE_WATER_RE = /\b(water|agua)\b/i;

// Shared by both the bring-your-own-key (direct to Anthropic) and shared-key (via the
// scan-receipt Edge Function proxy) paths — both return the same raw Anthropic response shape.
function normalizeReceipt(data: { content: { type: string; text: string }[] }): ParsedReceipt {
  const text = data.content.find((c) => c.type === 'text')?.text ?? '';
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  // No JSON at all means the model answered in prose — almost always "too small/blurry to read",
  // typically a whole-table photo where the receipt is a thin strip after Claude's downscale.
  if (!jsonMatch) throw new Error(UNREADABLE_RECEIPT);

  let parsed: ParsedReceipt;
  try {
    parsed = JSON.parse(jsonMatch[0]) as ParsedReceipt;
  } catch {
    throw new Error(UNREADABLE_RECEIPT);
  }

  // Normalize whatever date format the model returned to the app's standard "Jan 4, 2027" format
  if (parsed.receiptDate) {
    parsed.receiptDate = fmtDate(parsed.receiptDate) || parsed.receiptDate;
  }

  // Ensure quantity defaults
  parsed.items = (parsed.items ?? []).map((i) => ({ ...i, quantity: i.quantity ?? 1 }));
  // Free water is nobody's share of anything: a $0 "Tap water" line is a row to read past on every
  // screen after this one. The prompt says to leave it out; this is the guarantee, since it also
  // covers the shared-key path (whose prompt lives in the Edge Function) without a redeploy.
  // Water that was paid for has a price, so it stays.
  parsed.items = parsed.items.filter((i) => !(Math.abs(i.price) < 0.005 && FREE_WATER_RE.test(i.name ?? '')));
  parsed.extraCharges = parsed.extraCharges ?? [];

  // A gratuity the restaurant printed and added into the total is a charge on the bill, not a tip
  // the customer chose. The prompt says so, but a model still sometimes files "Gratuity (18%)" under
  // `tip`; the label it read beside the figure is the tell. Moving it keeps the total unchanged.
  if (parsed.tip > 0 && parsed.tipLabel && isPrintedGratuity(parsed.tipLabel)) {
    parsed.extraCharges.push({ name: parsed.tipLabel.trim(), amount: parsed.tip });
    parsed.tip = 0;
  }
  delete parsed.tipLabel;

  // Two printed totals (cash and card) only mean anything if the card one is genuinely higher —
  // anything else is a misread, so drop the pair and keep the single total. When they are real,
  // `total` is the cash figure: the card surcharge is added back as a charge the user opts into.
  const { cashTotal, cardTotal } = parsed;
  if (typeof cashTotal === 'number' && typeof cardTotal === 'number' && cardTotal > cashTotal + 0.005) {
    parsed.total = cashTotal;
  } else {
    delete parsed.cashTotal;
    delete parsed.cardTotal;
    delete parsed.cardTotalLabel;
  }

  if (!parsed.subtotal && parsed.items?.length) {
    parsed.subtotal = parsed.items.reduce((s, i) => s + i.price, 0);
  }
  if (!parsed.total) {
    const extraNet = parsed.extraCharges.reduce((s, c) => s + (c.isDiscount ? -c.amount : c.amount), 0);
    parsed.total = (parsed.subtotal ?? 0) + (parsed.tax ?? 0) + (parsed.tip ?? 0) + extraNet;
  }

  return parsed;
}

async function callAnthropic(base64Image: string, apiKey: string, model: string) {
  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
      ...(Platform.OS === 'web' ? { 'anthropic-dangerous-direct-browser-access': 'true' } : {}),
    },
    body: JSON.stringify({
      model,
      max_tokens: MAX_TOKENS,
      // Thinking stays on at medium effort: with it off (or at low), long multi-guest receipts
      // came back with standalone upcharge lines dropped, so items stopped summing to the
      // subtotal. MAX_TOKENS has to leave room for it — at 4096 the thinking could use the whole
      // budget before any JSON was written ("no JSON in response").
      output_config: { effort: 'medium' },
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'image',
              source: { type: 'base64', media_type: 'image/jpeg', data: base64Image },
            },
            { type: 'text', text: 'Parse this receipt.' },
          ],
        },
      ],
    }),
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error((err as { error?: { message?: string } }).error?.message ?? `API error ${response.status}`);
  }

  return (await response.json()) as { content: { type: string; text: string }[] };
}

export async function parseReceipt(
  base64Image: string,
  apiKey: string,
): Promise<ParsedReceipt> {
  const parseWithModel = async (model: string) => normalizeReceipt(await callAnthropic(base64Image, apiKey, model));

  try {
    const result = await parseWithModel(FIRST_MODEL);
    if (isReceiptSane(result)) return result;
    // The math doesn't reconcile — likely a misread digit. One retry with a stronger model
    // before trusting it; if that retry itself fails outright, the original read is still the
    // best thing to show the user rather than a hard error.
    try {
      return await parseWithModel(RETRY_MODEL);
    } catch {
      return result;
    }
  } catch {
    // The first read wasn't even parseable JSON (often a truncation on a very long receipt) —
    // retry once with the stronger model. If this also throws, let that error propagate to the caller.
    return parseWithModel(RETRY_MODEL);
  }
}

/**
 * How many degrees clockwise the photo must be turned to level its text, asked of the scan-receipt
 * function. 0 on any failure (an older function that doesn't know the question, no signal, a muddled
 * answer) — a photo that isn't straightened is just read as it was before.
 */
export async function measureReceiptTilt(
  base64Image: string,
  supabaseUrl: string,
  accessToken: string,
  signal?: AbortSignal,
): Promise<number> {
  try {
    const response = await fetch(`${supabaseUrl}/functions/v1/scan-receipt`, {
      signal,
      method: 'POST',
      headers: { 'content-type': 'application/json', 'Authorization': `Bearer ${accessToken}` },
      body: JSON.stringify({ image: base64Image, tilt: true }),
    });
    if (!response.ok) return 0;
    const n = Number(((await response.json()) as { rotate?: unknown }).rotate);
    return Number.isFinite(n) ? n : 0;
  } catch {
    if (signal?.aborted) throw new Error('aborted');
    return 0;
  }
}

/** A line item read so far while a scan streams in. */
export type StreamedItem = { name: string; price: number };

/**
 * The line items already complete in the model's reply so far (which is JSON being written out):
 * every `{…}` object finished inside the "items" array, in order. Whatever's half written is left for
 * the next chunk.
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
    else if (ch === '{') { if (depth === 0) start = i; depth++; }
    else if (ch === '}') {
      depth--;
      if (depth === 0 && start >= 0) {
        try {
          const o = JSON.parse(text.slice(start, i + 1)) as { name?: unknown; price?: unknown; quantity?: unknown };
          if (typeof o.name === 'string' && typeof o.price === 'number'
            && !(Math.abs(o.price) < 0.005 && FREE_WATER_RE.test(o.name))) {
            const q = typeof o.quantity === 'number' && o.quantity > 1 ? ` ×${o.quantity}` : '';
            out.push({ name: o.name + q, price: o.price });
          }
        } catch { /* not a whole item yet */ }
        start = -1;
      }
    } else if (ch === ']' && depth === 0) break;
  }
  return out;
}

// Same result as parseReceipt, but routed through the scan-receipt Edge Function so the app
// owner's shared Anthropic key never reaches this device — only their own Supabase session
// token does, which the function uses to verify they're actually allowed to use it. The Edge
// Function performs its own retry server-side, so this just normalizes whatever
// final result it returns.
//
// Asked to stream, the function sends the model's reply as it's written (server-sent events), and
// `onItems` is given the line items read so far each time another one is complete. A function that
// doesn't stream yet just answers with the whole JSON, which is handled as before.
export async function parseReceiptViaProxy(
  base64Image: string,
  supabaseUrl: string,
  accessToken: string,
  signal?: AbortSignal,
  onItems?: (items: StreamedItem[]) => void,
): Promise<ParsedReceipt> {
  // Long multi-guest receipts legitimately take 20-30s (thinking is on for accuracy), so this is
  // only a backstop against a hung request — generous enough never to cut off a real read.
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 90_000);
  signal?.addEventListener('abort', () => controller.abort());
  // expo/fetch can hand the body over as it arrives; React Native's own fetch can't.
  const doFetch = onItems && Platform.OS !== 'web' ? expoFetch : fetch;
  const response = await doFetch(`${supabaseUrl}/functions/v1/scan-receipt`, {
    signal: controller.signal,
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'Authorization': `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ image: base64Image, ...(onItems ? { stream: true } : {}) }),
  }).catch((e) => {
    // A user cancel (the caller's signal) rethrows as-is so the caller can stay silent; only our
    // own timeout turns into the friendly unreadable message.
    if (signal?.aborted) throw e;
    throw controller.signal.aborted ? new Error(UNREADABLE_RECEIPT) : e;
  }).finally(() => clearTimeout(timeout));

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error ?? `Server error ${response.status}`);
  }

  const streaming = (response.headers.get('content-type') ?? '').includes('text/event-stream') && response.body;
  if (!streaming) {
    const data = (await response.json()) as { content: { type: string; text: string }[] };
    return normalizeReceipt(data);
  }

  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let text = '';
  let shown = 0;
  const handle = (line: string) => {
    if (!line.startsWith('data:')) return;
    let ev: { type?: string; delta?: { type?: string; text?: string }; error?: { message?: string } };
    try { ev = JSON.parse(line.slice(5).trim()); } catch { return; }
    if (ev.type === 'retry') { text = ''; shown = 0; }
    else if (ev.type === 'error') throw new Error(ev.error?.message ?? UNREADABLE_RECEIPT);
    else if (ev.type === 'content_block_delta' && ev.delta?.type === 'text_delta') {
      text += ev.delta.text ?? '';
      const items = itemsSoFar(text);
      if (items.length !== shown) { shown = items.length; onItems?.(items); }
    }
  };
  const timer = setTimeout(() => controller.abort(), 90_000);
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      lines.forEach(handle);
    }
    handle(buffer);
  } catch (e) {
    if (signal?.aborted) throw e;
    throw controller.signal.aborted ? new Error(UNREADABLE_RECEIPT) : e;
  } finally {
    clearTimeout(timer);
  }
  return normalizeReceipt({ content: [{ type: 'text', text }] });
}

/**
 * The same read as parseReceiptViaProxy, but as an iOS background upload: it goes on with the app out
 * of sight and answers when the app is next running. It can't stream, so it's the stand-in for a read
 * cut off by leaving the app rather than the way scans normally run. Native only; throws elsewhere.
 */
export async function parseReceiptInBackground(
  base64Image: string,
  supabaseUrl: string,
  accessToken: string,
  signal?: AbortSignal,
): Promise<ParsedReceipt> {
  if (Platform.OS === 'web') throw new Error('No background upload on web');
  const { File, Paths } = await import('expo-file-system');
  const body = new File(Paths.cache, `scan-${Date.now().toString(36)}.json`);
  body.write(JSON.stringify({ image: base64Image }));
  try {
    const task = body.createUploadTask(`${supabaseUrl}/functions/v1/scan-receipt`, {
      httpMethod: 'POST',
      sessionType: 'background',
      headers: { 'content-type': 'application/json', 'Authorization': `Bearer ${accessToken}` },
    });
    signal?.addEventListener('abort', () => task.cancel());
    const res = await task.uploadAsync();
    if (res.status < 200 || res.status >= 300) {
      let message: string | undefined;
      try { message = (JSON.parse(res.body) as { error?: string }).error; } catch { /* not JSON */ }
      throw new Error(message ?? `Server error ${res.status}`);
    }
    return normalizeReceipt(JSON.parse(res.body));
  } finally {
    try { body.delete(); } catch { /* already gone */ }
  }
}
