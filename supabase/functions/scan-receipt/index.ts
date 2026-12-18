// Proxies a receipt-scan request to Anthropic using the app owner's own key (ANTHROPIC_API_KEY,
// a server secret never shipped to the client) — only for callers whose profiles.uses_shared_key
// flag is set. Returns the raw Anthropic response; the client does the same JSON-extraction and
// normalization it already does for the bring-your-own-key path (see src/utils/receiptParser.ts).
//
// Keep the prompt/model/retry logic below in sync with src/utils/receiptParser.ts — this function
// runs in Deno and can't import from there, so it's intentionally duplicated. If you change one,
// change the other.
//
// Deploy: supabase functions deploy scan-receipt
import { createClient } from 'jsr:@supabase/supabase-js@2';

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

// The first read is the cheap model, on a photo that has been straightened first (see TILT below):
// on a tilted receipt Haiku slides the price column one row against the names (a $72 line came back
// as $3), and since shifted prices still add up to the subtotal nothing downstream notices. Level,
// it reads them right. A read whose math doesn't add up is redone with the stronger model — not the
// older 'claude-sonnet-5', which makes the same shifted-price mistake Haiku does.
const FIRST_MODEL = 'claude-haiku-5-5';
const RETRY_MODEL = 'claude-sonnet-5-5';
const MAX_TOKENS = 16000; // shared with thinking — see the comment on output_config below

type ParsedReceiptLike = {
  items?: { price: number }[];
  subtotal?: number;
  tax?: number;
  tip?: number;
  extraCharges?: { amount: number; isDiscount?: boolean }[];
  total?: number;
  cashTotal?: number | null;
};

function withinTolerance(a: number, b: number): boolean {
  return Math.abs(a - b) <= Math.max(0.05, Math.abs(b) * 0.002);
}

function isReceiptSane(parsed: ParsedReceiptLike): boolean {
  if (!parsed.items?.length) return false;
  // $0 lines are real on restaurant receipts (free water, refills, chips), so only a negative
  // price is a misread. Rejecting $0 sent nearly every scan to the slow retry.
  if (parsed.items.some((i) => i.price < 0)) return false;
  const itemsSum = parsed.items.reduce((s, i) => s + i.price, 0);
  const extraNet = (parsed.extraCharges ?? []).reduce((s, c) => s + (c.isDiscount ? -c.amount : c.amount), 0);
  // A receipt may print its subtotal after a comp or discount, so items less the discounts counts too.
  const discounts = (parsed.extraCharges ?? []).reduce((s, c) => s + (c.isDiscount ? c.amount : 0), 0);
  const netOfDiscounts = !withinTolerance(itemsSum, parsed.subtotal ?? 0) && withinTolerance(itemsSum - discounts, parsed.subtotal ?? 0);
  if (!netOfDiscounts && !withinTolerance(itemsSum, parsed.subtotal ?? 0)) return false;
  // The lines add up to the CASH total on a receipt that prints both — the card total is that
  // plus a surcharge that isn't printed as a line of its own, so it would never reconcile.
  const against = typeof parsed.cashTotal === 'number' ? parsed.cashTotal : parsed.total ?? 0;
  // (When the printed subtotal is already net of the discounts, they're not taken off again.)
  const charges = netOfDiscounts ? extraNet + discounts : extraNet;
  if (!withinTolerance((parsed.subtotal ?? 0) + (parsed.tax ?? 0) + (parsed.tip ?? 0) + charges, against)) return false;
  return true;
}

// Best-effort extraction just for the server-side sanity check — the client re-does this
// properly (with date normalization etc.) on whichever raw response this function returns.
function tryExtractReceipt(data: { content?: { type: string; text: string }[] }): ParsedReceiptLike | null {
  const text = data.content?.find((c) => c.type === 'text')?.text ?? '';
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) return null;
  try {
    return JSON.parse(jsonMatch[0]) as ParsedReceiptLike;
  } catch {
    return null;
  }
}

// Browsers send a CORS preflight (OPTIONS) before the real request for any cross-origin fetch
// with custom headers like Authorization — without these, that preflight gets no
// Access-Control-Allow-Origin header and the browser blocks the real request before it's ever
// sent. curl doesn't enforce CORS, which is why this can pass a curl test and still fail from a
// real browser.
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...corsHeaders } });
}

type CallOptions = { system?: string; effort?: string; text?: string; maxTokens?: number };

async function callAnthropic(anthropicKey: string, base64Image: string, model: string, stream = false, opts: CallOptions = {}) {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': anthropicKey,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model,
      max_tokens: opts.maxTokens ?? MAX_TOKENS,
      ...(stream ? { stream: true } : {}),
      // Thinking stays on at medium effort: with it off (or at low), long multi-guest receipts
      // came back with standalone upcharge lines dropped, so items stopped summing to the
      // subtotal. MAX_TOKENS has to leave room for it — at 4096 the thinking could use the whole
      // budget before any JSON was written ("no JSON in response").
      output_config: { effort: opts.effort ?? 'medium' },
      system: opts.system ?? SYSTEM_PROMPT,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: base64Image } },
            { type: 'text', text: opts.text ?? 'Parse this receipt.' },
          ],
        },
      ],
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: { message?: string } })?.error?.message ?? `Anthropic API error ${res.status}`);
  }
  return stream ? res : await res.json();
}


// TILT. A receipt photographed at an angle reads wrong (see FIRST_MODEL), so the app asks here how
// crooked the photo is, turns it level itself, and only then sends it to be read. Two cheap looks
// are averaged — a single one is off by up to ~3 degrees, and the read tolerates about 2 — and if
// the two disagree widely the photo is left alone rather than turned the wrong way.
const TILT_PROMPT = `You measure how crooked a photographed receipt is. Look at the printed lines of text. Return ONLY JSON: {"rotate": number}, where "rotate" is the number of degrees, from -45 to 45, the photo must be turned CLOCKWISE (negative = counter-clockwise) so the printed text lines run perfectly horizontal. 0 if already level. Judge by the text lines, not by the edges of the paper or the table.`;

async function measureTilt(anthropicKey: string, base64Image: string): Promise<number | null> {
  try {
    const res = await callAnthropic(anthropicKey, base64Image, FIRST_MODEL, false,
      { system: TILT_PROMPT, effort: 'low', text: 'How many degrees clockwise?', maxTokens: 4000 });
    const text = (res as { content?: { type: string; text: string }[] }).content?.find((c) => c.type === 'text')?.text ?? '';
    const match = text.match(/\{[\s\S]*\}/);
    const n = match ? Number(JSON.parse(match[0]).rotate) : NaN;
    return Number.isFinite(n) ? Math.max(-45, Math.min(45, n)) : null;
  } catch {
    return null;
  }
}

async function tiltOf(anthropicKey: string, base64Image: string): Promise<number> {
  const [a, b] = await Promise.all([measureTilt(anthropicKey, base64Image), measureTilt(anthropicKey, base64Image)]);
  if (a === null || b === null) return 0;
  if (Math.abs(a - b) > 6) return 0;
  return Math.round(((a + b) / 2) * 10) / 10;
}

// Sends one streamed Anthropic reply on to the app as it arrives (server-sent events, untouched), and
// returns the text of the answer, for judging it once it's whole.
async function pipeStream(res: Response, write: (chunk: Uint8Array) => Promise<void>): Promise<string> {
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    await write(value);
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      try {
        const ev = JSON.parse(line.slice(5).trim());
        if (ev.type === 'content_block_delta' && ev.delta?.type === 'text_delta') text += ev.delta.text ?? '';
      } catch { /* a line that isn't JSON */ }
    }
  }
  return text;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) return json({ error: 'Missing Authorization header' }, 401);

  let body: { image?: string; stream?: boolean; tilt?: boolean };
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Invalid request body' }, 400);
  }
  const base64Image = body.image;
  if (!base64Image) return json({ error: 'Missing image' }, 400);

  const url = Deno.env.get('SUPABASE_URL')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;

  const callerClient = createClient(url, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: { user }, error: userError } = await callerClient.auth.getUser();
  if (userError || !user) return json({ error: 'Unauthorized' }, 401);

  // Defense in depth — don't trust a client-side flag, re-check the real row before spending
  // the owner's key on this request.
  const { data: profile, error: profileError } = await callerClient
    .from('profiles').select('uses_shared_key').eq('id', user.id).maybeSingle();
  if (profileError || !profile?.uses_shared_key) {
    return json({ error: 'Not authorized to use the shared key' }, 403);
  }

  const anthropicKey = Deno.env.get('ANTHROPIC_API_KEY');
  if (!anthropicKey) return json({ error: 'Server is not configured with a shared key' }, 500);

  // Only asked how crooked the photo is: answered with the turn (degrees clockwise) that levels it.
  if (body.tilt) return json({ rotate: await tiltOf(anthropicKey, base64Image) }, 200);

  // Streamed: the app is sent the reply as it's written, so it can show each item as it's read. A
  // reply that doesn't add up is followed by `retry` and the stronger model's, which replaces it.
  if (body.stream) {
    const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
    const writer = writable.getWriter();
    const encoder = new TextEncoder();
    const write = (chunk: Uint8Array) => writer.write(chunk);
    (async () => {
      try {
        const firstRes = await callAnthropic(anthropicKey, base64Image, FIRST_MODEL, true) as Response;
        const firstText = await pipeStream(firstRes, write);
        const firstParsed = tryExtractReceipt({ content: [{ type: 'text', text: firstText }] });
        if (!(firstParsed && isReceiptSane(firstParsed))) {
          try {
            const retryRes = await callAnthropic(anthropicKey, base64Image, RETRY_MODEL, true) as Response;
            await write(encoder.encode('data: {"type":"retry"}\n\n'));
            await pipeStream(retryRes, write);
          } catch { /* keep the first read */ }
        }
      } catch (e) {
        const message = e instanceof Error ? e.message : 'Unknown error';
        await write(encoder.encode(`data: ${JSON.stringify({ type: 'error', error: { message } })}\n\n`)).catch(() => {});
      } finally {
        await writer.close().catch(() => {});
      }
    })();
    return new Response(readable, {
      status: 200,
      headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', ...corsHeaders },
    });
  }

  try {
    const first = await callAnthropic(anthropicKey, base64Image, FIRST_MODEL);
    const firstParsed = tryExtractReceipt(first);

    if (firstParsed && isReceiptSane(firstParsed)) return json(first, 200);

    // Either unparseable JSON (often a truncation on a very long receipt) or the numbers didn't
    // reconcile (likely a misread digit) — one retry with a stronger model before trusting it.
    // If the retry itself throws, fall back to the original response rather than a hard error.
    try {
      const retry = await callAnthropic(anthropicKey, base64Image, RETRY_MODEL);
      return json(retry, 200);
    } catch {
      return json(first, 200);
    }
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : 'Unknown error' }, 502);
  }
});
