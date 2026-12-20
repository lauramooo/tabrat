import { fetch as expoFetch } from 'expo/fetch';
import { Platform } from 'react-native';
import { supabase } from '@/lib/supabase';
import type { ParsedReceipt } from '@/types';
import { fmtDate } from '@/utils/date';
import { SERVICE_CHARGE_RE } from '@/utils/calculator';
import { cleanScannedItem } from '@/utils/items';

// A receipt is read by the `read-receipt` Edge Function (supabase/functions/read-receipt): the
// prompt, the model, the arithmetic and the checks all live there, so how a receipt is read can
// change without an app update. This file is the phone's side of it — sending the photo, showing
// the lines as they arrive, collecting the answer of a scan the app was away for — and the last
// tidy of the receipt before it becomes a bill.

export const UNREADABLE_RECEIPT = "Couldn't read this receipt. Crop closer to just the receipt, or retake the photo.";

// A water line with no money on it — "Water", "Tap water", "Jug of water", "Agua". Matched on the
// word, so a priced bottle of Aqua Panna isn't caught by name alone (the $0 test is what spares it).
// What a restaurant calls a tip it has already charged — never a bare "Tip", which is the customer's line.
// Every word for it that `isServiceCharge` knows (so the banner and the on-bill tag follow), except a bare
// "Tip" and a "Suggested tip", which are the customer's line, not a charge.
const isPrintedGratuity = (label: string) =>
  SERVICE_CHARGE_RE.test(label) && !/^\W*tips?\W*[\d.,%$ ()]*$/i.test(label) && !/suggest/i.test(label);
const FREE_WATER_RE = /\b(water|agua)\b/i;

/** What a scan comes back as: the receipt, and whether it accounts for its own printed totals (`why` says what didn't, when it doesn't). */
export type ScanResult = { receipt: ParsedReceipt; ok: boolean; why: string | null };
type Settled = { receipt?: unknown; ok?: unknown; why?: unknown };

/** The function's finished receipt, made the bill's: the date in the app's form, every line safe to show, free water and a printed gratuity put where they belong. */
function finishReceipt(raw: unknown): ParsedReceipt {
  if (!raw || typeof raw !== 'object') throw new Error(UNREADABLE_RECEIPT);
  const parsed = { ...(raw as ParsedReceipt) };
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  parsed.subtotal = num(parsed.subtotal); parsed.tax = num(parsed.tax); parsed.tip = num(parsed.tip); parsed.total = num(parsed.total);
  parsed.restaurantName = parsed.restaurantName || undefined;
  parsed.receiptDate = parsed.receiptDate ? (fmtDate(parsed.receiptDate) || parsed.receiptDate) : undefined;

  // Every line made safe to show and add up — see cleanScannedItem.
  parsed.items = (Array.isArray(parsed.items) ? parsed.items : []).map(cleanScannedItem);
  // Free water is nobody's share of anything: a $0 "Tap water" line is a row to read past on every
  // screen after this one. Water that was paid for has a price, so it stays.
  parsed.items = parsed.items.filter((i) => !(Math.abs(i.price) < 0.005 && FREE_WATER_RE.test(i.name ?? '')));
  parsed.extraCharges = Array.isArray(parsed.extraCharges) ? [...parsed.extraCharges] : [];

  // A gratuity the restaurant printed and added into the total is a charge on the bill, not a tip
  // the customer chose. The function is told so, but a model still sometimes files "Gratuity (18%)"
  // under `tip`; the label it read beside the figure is the tell. Moving it keeps the total unchanged.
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

  if (!parsed.subtotal && parsed.items.length) parsed.subtotal = parsed.items.reduce((s, i) => s + i.price, 0);
  if (!parsed.total) {
    const extraNet = parsed.extraCharges.reduce((s, c) => s + (c.isDiscount ? -c.amount : c.amount), 0);
    parsed.total = parsed.subtotal + parsed.tax + parsed.tip + extraNet;
  }
  return parsed;
}

const asResult = (settled: Settled): ScanResult => ({
  receipt: finishReceipt(settled.receipt),
  ok: settled.ok === true,
  why: typeof settled.why === 'string' ? settled.why : null,
});

const functionUrl = (supabaseUrl: string) => `${supabaseUrl}/functions/v1/read-receipt`;

/** A name for one scan, made up here, that the function files its answer under (a UUID, which is what the table keys on). */
export function newScanId(): string {
  const hex = (n: number) => Array.from({ length: n }, () => Math.floor(Math.random() * 16).toString(16)).join('');
  return `${hex(8)}-${hex(4)}-4${hex(3)}-${'89ab'[Math.floor(Math.random() * 4)]}${hex(3)}-${hex(12)}`;
}

/**
 * How many degrees clockwise the photo must be turned to level its text. 0 on any failure (no
 * signal, a muddled answer) — a photo that isn't straightened is just read as it is.
 */
export async function measureReceiptTilt(
  base64Image: string,
  supabaseUrl: string,
  accessToken: string,
  signal?: AbortSignal,
): Promise<number> {
  try {
    const response = await fetch(functionUrl(supabaseUrl), {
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
 * Has the photo read. The function sends progress as it goes (server-sent events): the lines read so
 * far — handed to `onItems` — then the finished receipt. `job` names the scan, so that if this
 * connection is lost (the app was left, the signal dropped) the read still finishes on the server
 * and `collectScan` can fetch its answer. Rejects if the connection ends before the answer arrives.
 */
export async function readReceipt(
  base64Image: string,
  o: { supabaseUrl: string; accessToken: string; job?: string; signal?: AbortSignal; onItems?: (items: StreamedItem[]) => void;
    /** The receipt's rows as read on the phone (`readReceiptRows`), sent with the photo when there are any. */ rows?: string },
): Promise<ScanResult> {
  // A long receipt that needs the stronger model can take half a minute or more, so this is only a
  // backstop against a hung request — generous enough never to cut off a real read.
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 120_000);
  o.signal?.addEventListener('abort', () => controller.abort());
  const fail = (e: unknown): never => {
    // A cancel (the caller's signal) rethrows as-is so the caller can stay silent; our own timeout is a receipt we couldn't read.
    if (o.signal?.aborted) throw e;
    throw controller.signal.aborted ? new Error(UNREADABLE_RECEIPT) : e;
  };
  try {
    // expo/fetch can hand the body over as it arrives; React Native's own fetch can't.
    const doFetch = Platform.OS !== 'web' ? expoFetch : fetch;
    const response = await doFetch(functionUrl(o.supabaseUrl), {
      signal: controller.signal,
      method: 'POST',
      headers: { 'content-type': 'application/json', 'Authorization': `Bearer ${o.accessToken}` },
      body: JSON.stringify({ image: base64Image, stream: true, ...(o.job ? { job: o.job } : {}), ...(o.rows ? { rows: o.rows } : {}) }),
    }).catch(fail);

    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error((err as { error?: string }).error ?? `Server error ${response.status}`);
    }
    if (!(response.headers.get('content-type') ?? '').includes('text/event-stream') || !response.body) {
      return asResult((await response.json()) as Settled);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let result: ScanResult | null = null;
    const handle = (line: string) => {
      if (!line.startsWith('data:')) return;
      let ev: { type?: string; items?: StreamedItem[]; message?: string } & Settled;
      try { ev = JSON.parse(line.slice(5).trim()); } catch { return; }
      if (ev.type === 'items' && Array.isArray(ev.items)) o.onItems?.(ev.items);
      else if (ev.type === 'retry') o.onItems?.([]);
      else if (ev.type === 'error') throw new Error(ev.message || UNREADABLE_RECEIPT);
      else if (ev.type === 'result') result = asResult(ev);
    };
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
      fail(e);
    }
    if (!result) throw new Error('The scan was interrupted.');
    return result;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * The answer of a scan this phone stopped listening to — the app was left while it ran. Waits for it
 * while the server is still reading. null when there's nothing to collect (the photo never arrived,
 * or the wait ran out), which the caller answers by reading again; throws what the read failed with.
 */
export async function collectScan(job: string, signal?: AbortSignal, waitMs = 75_000): Promise<ScanResult | null> {
  const until = Date.now() + waitMs;
  for (;;) {
    if (signal?.aborted) throw new Error('aborted');
    const { data, error } = await supabase.from('scan_jobs').select('status, result, error').eq('id', job).maybeSingle();
    if (error || !data) return null;
    if (data.status === 'done' && data.result) return asResult(data.result as Settled);
    if (data.status === 'failed') throw new Error(data.error || UNREADABLE_RECEIPT);
    if (data.status !== 'reading' || Date.now() > until) return null;
    await new Promise((r) => setTimeout(r, 1500));
  }
}

/** Tells the server a scan isn't wanted any more (cancelled, or re-read straightened), so it doesn't go on to the costly second read for nobody. */
export function cancelScan(job: string): void {
  supabase.from('scan_jobs').upsert({ id: job, status: 'cancelled' }).then(() => {}, () => {});
}
