// Reads a receipt photo with the app owner's Anthropic key (ANTHROPIC_API_KEY, a server secret that
// never reaches a phone), for callers whose profiles.uses_shared_key flag is set.
//
// This replaces `scan-receipt`, which stays deployed for app versions that still call it. What's
// different here:
//   - The model only copies out what's printed; the adding up and the checking are code (receipt.ts),
//     and the app is sent the finished receipt rather than the model's raw reply. Changing how a
//     receipt is read is then a deploy of this function, with no app update.
//   - Every photo is read twice at once. Two reads that both account for the printed totals to the
//     cent and agree are the answer; anything else is read again on the stronger model, and if that
//     doesn't add up either, the app is told what didn't.
//   - Given a `job` id, the read carries on after the phone stops listening (the app was left, the
//     signal dropped) and its answer is kept in `scan_jobs` for the app to collect — so leaving
//     mid-scan no longer means paying for the read twice, or losing it.
//
// Body: { image: base64 JPEG, stream?: boolean, tilt?: boolean, rows?: string, job?: uuid }
//   tilt   → { rotate } — how many degrees clockwise levels the photo. Asked alongside the read.
//   stream → server-sent events: {type:'items', items}, {type:'retry'}, {type:'result', receipt, ok, why}, {type:'error', message}
//   else   → { receipt, ok, why }
//
// A streamed read whose app was left before it finished sends one notification when it's done — see `whereToTell`.
//
// Deploy: supabase functions deploy read-receipt
import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2';
import {
  extractJson, FIRST_MODEL, isPushAddress, itemsSoFar, MAX_TOKENS, readTwice, ROWS_NOTE, scanNotice, SYSTEM_PROMPT, TILT_PROMPT,
  type ReadOutcome, type StreamedItem,
} from './receipt.ts';

declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void } | undefined;

// A browser sends a preflight before any cross-origin request with an Authorization header; without
// these it never sends the real one. (curl doesn't, which is why this can pass a curl test and fail on web.)
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...corsHeaders } });

type CallOptions = { model: string; system: string; text: string; effort: string; maxTokens: number; onText?: (soFar: string) => void };

/** One Messages call. Streamed from Anthropic whenever someone wants the text as it's written; returns the whole text either way. */
async function callAnthropic(key: string, image: string, o: CallOptions): Promise<string> {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: o.model,
      max_tokens: o.maxTokens,
      ...(o.onText ? { stream: true } : {}),
      // Thinking stays on at medium effort: lower, and long multi-guest receipts came back with lines dropped.
      output_config: { effort: o.effort },
      system: o.system,
      messages: [{
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: image } },
          { type: 'text', text: o.text },
        ],
      }],
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: { message?: string } })?.error?.message ?? `Anthropic API error ${res.status}`);
  }
  const textIn = (data: { content?: { type: string; text?: string }[] }) => data.content?.find((c) => c.type === 'text')?.text ?? '';
  if (!o.onText) return textIn(await res.json());

  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = '', text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      let ev: { type?: string; delta?: { type?: string; text?: string }; error?: { message?: string } };
      try { ev = JSON.parse(line.slice(5).trim()); } catch { continue; }
      if (ev.type === 'error') throw new Error(ev.error?.message ?? 'The read was cut off');
      if (ev.type === 'content_block_delta' && ev.delta?.type === 'text_delta') { text += ev.delta.text ?? ''; o.onText(text); }
    }
  }
  return text;
}

// TILT. A receipt photographed at an angle reads wrong — the amounts slide a row against the names —
// so the app asks how crooked the photo is, turns it level itself and has it read again. Two cheap
// looks are averaged (one alone is off by up to ~3 degrees, and the read tolerates about 2); if they
// disagree widely the photo is left alone rather than turned the wrong way.
async function measureTilt(key: string, image: string): Promise<number | null> {
  try {
    const text = await callAnthropic(key, image, { model: FIRST_MODEL, system: TILT_PROMPT, effort: 'low', text: 'How many degrees clockwise?', maxTokens: 4000 });
    const n = Number((extractJson(text) as { rotate?: unknown } | null)?.rotate);
    return Number.isFinite(n) ? Math.max(-45, Math.min(45, n)) : null;
  } catch {
    return null;
  }
}
async function tiltOf(key: string, image: string): Promise<number> {
  const [a, b] = await Promise.all([measureTilt(key, image), measureTilt(key, image)]);
  if (a === null || b === null || Math.abs(a - b) > 6) return 0;
  return Math.round(((a + b) / 2) * 10) / 10;
}

type Progress = { items?: (items: StreamedItem[]) => void; retry?: () => void; stopped?: () => Promise<boolean> };

/**
 * The read itself (receipt.ts's `readTwice`): two first reads at once, the stronger model when they
 * don't settle it. Only the first of the two is shown as it's written. Whatever comes back is the
 * best there is — an answer that still doesn't add up is returned with `ok: false` and the reason,
 * for the app to say so, rather than thrown away.
 */
function readReceipt(key: string, image: string, rows: string | undefined, progress: Progress): Promise<ReadOutcome> {
  return readTwice(async (model, which) => {
    let shown = 0;
    const text = await callAnthropic(key, image, {
      model, system: SYSTEM_PROMPT, effort: 'medium', maxTokens: MAX_TOKENS,
      text: rows ? ROWS_NOTE(rows) : 'Parse this receipt.',
      ...(progress.items && which === 0 ? { onText: (soFar: string) => {
        const items = itemsSoFar(soFar);
        if (items.length !== shown) { shown = items.length; progress.items!(items); }
      } } : {}),
    });
    return extractJson(text);
  }, { retry: progress.retry, stopped: progress.stopped });
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) return json({ error: 'Missing Authorization header' }, 401);

  let body: { image?: string; stream?: boolean; tilt?: boolean; rows?: string; job?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Invalid request body' }, 400);
  }
  const image = body.image;
  if (!image || typeof image !== 'string') return json({ error: 'Missing image' }, 400);
  const rows = typeof body.rows === 'string' && body.rows.trim() ? body.rows.slice(0, 20000) : undefined;
  const job = typeof body.job === 'string' && UUID.test(body.job) ? body.job : null;

  const callerClient: SupabaseClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: { user }, error: userError } = await callerClient.auth.getUser();
  if (userError || !user) return json({ error: 'Unauthorized' }, 401);

  // Never trust a client-side flag: the real row is checked before the owner's key is spent.
  const { data: profile, error: profileError } = await callerClient
    .from('profiles').select('uses_shared_key').eq('id', user.id).maybeSingle();
  if (profileError || !profile?.uses_shared_key) return json({ error: 'Not authorized to use the shared key' }, 403);

  const key = Deno.env.get('ANTHROPIC_API_KEY');
  if (!key) return json({ error: 'Server is not configured with a shared key' }, 500);

  if (body.tilt) return json({ rotate: await tiltOf(key, image) }, 200);

  // The job's row: written as the caller (row-level security keeps it theirs), and never allowed to
  // fail the read — a scan that can't be saved for later is still a scan.
  const jobs = () => callerClient.from('scan_jobs');
  const quietly = async (what: string, run: () => PromiseLike<{ error: { message: string } | null }>) => {
    if (!job) return;
    try {
      const { error } = await run();
      if (error) console.error(what, error.message);
    } catch (e) {
      console.error(what, e instanceof Error ? e.message : e);
    }
  };
  // Opened without touching a row that's already there: the app may have cancelled this scan before its photo finished arriving.
  const openJob = () => quietly('scan job not opened', () => jobs().upsert({ id: job, user_id: user.id, status: 'reading' }, { onConflict: 'id', ignoreDuplicates: true }));
  const saveJob = (fields: Record<string, unknown>) => quietly('scan job not saved', () => jobs().upsert({ id: job, user_id: user.id, ...fields }));
  // Asked before the costly second read: has the app said it no longer wants this scan?
  const stopped = async (): Promise<boolean> => {
    if (!job) return false;
    try {
      const { data } = await jobs().select('status').eq('id', job).maybeSingle();
      return data?.status === 'cancelled';
    } catch {
      return false;
    }
  };
  // Where to send word that the read is done: the app writes its push address onto the row when it's
  // left mid-scan and clears it on coming back (migration 0023). Looked up before the outcome is saved,
  // while the row still says whether the scan was cancelled.
  const whereToTell = async (): Promise<string | null> => {
    if (!job) return null;
    try {
      const { data } = await jobs().select('status, push_token').eq('id', job).maybeSingle();
      return data && data.status !== 'cancelled' && isPushAddress(data.push_token) ? data.push_token : null;
    } catch {
      return null;
    }
  };
  const tell = async (to: string | null, outcome: ReadOutcome | null) => {
    if (!to) return;
    try {
      const res = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ to, sound: 'default', ...scanNotice(outcome) }),
      });
      if (!res.ok) console.error('scan notice not sent', res.status);
    } catch (e) {
      console.error('scan notice not sent', e instanceof Error ? e.message : e);
    }
  };
  // Yesterday's answers are no use to anyone; clearing them here saves running a schedule for it.
  const tidy = async () => {
    if (!job) return;
    try {
      await callerClient.from('scan_jobs').delete().eq('user_id', user.id).lt('created_at', new Date(Date.now() - 24 * 3600 * 1000).toISOString());
    } catch { /* next time */ }
  };
  const failure = (e: unknown) => (e instanceof Error ? e.message : 'Unknown error');

  if (body.stream) {
    const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
    const writer = writable.getWriter();
    const encoder = new TextEncoder();
    // Once the phone has stopped listening a write throws; the read goes on regardless, for the job's row.
    let listening = true;
    const send = (event: unknown) => {
      if (!listening) return;
      writer.write(encoder.encode(`data: ${JSON.stringify(event)}\n\n`)).catch(() => { listening = false; });
    };
    const work = (async () => {
      await openJob();
      try {
        const settled = await readReceipt(key, image, rows, {
          items: (items) => send({ type: 'items', items }),
          retry: () => send({ type: 'retry' }),
          stopped,
        });
        console.log('read', settled.path, settled.ok ? 'ok' : settled.why);
        const to = await whereToTell();
        await saveJob({ status: 'done', result: settled });
        send({ type: 'result', ...settled });
        await tell(to, settled);
      } catch (e) {
        const to = await whereToTell();
        await saveJob({ status: 'failed', error: failure(e) });
        send({ type: 'error', message: failure(e) });
        await tell(to, null);
      } finally {
        await writer.close().catch(() => {});
        await tidy();
      }
    })();
    // Keeps the function alive until the read is finished and saved, listener or no listener.
    if (job && typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(work);
    return new Response(readable, {
      status: 200,
      headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', ...corsHeaders },
    });
  }

  try {
    await openJob();
    const settled = await readReceipt(key, image, rows, { stopped });
    console.log('read', settled.path, settled.ok ? 'ok' : settled.why);
    await saveJob({ status: 'done', result: settled });
    await tidy();
    return json(settled, 200);
  } catch (e) {
    await saveJob({ status: 'failed', error: failure(e) });
    return json({ error: failure(e) }, 502);
  }
});
