// The "Contact us" sheet (Home's rat bubble): saves the message (support_messages) and emails it to the app
// owner through Resend, with Reply-To set to the sender's own email, so answering it from the
// inbox goes straight back to them. The message is kept even if the email fails; a screenshot, if one
// came with it, only goes in the email.
//
// Secrets (supabase secrets set …):
//   RESEND_API_KEY      — from resend.com
//   CONTACT_TO_EMAIL    — where messages go (the owner's inbox)
//   CONTACT_FROM_EMAIL  — optional; the sender, on a domain verified in Resend. Without one,
//                         Resend's test sender is used, which can only send to the Resend account's own email.
//
// Deploy: supabase functions deploy contact
import { createClient } from 'jsr:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const MAX_LENGTH = 5000;
// A screenshot arrives as base64 JPEG; about 4 MB of image is plenty for a phone screenshot.
const MAX_SCREENSHOT_CHARS = 6_000_000;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...corsHeaders } });
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) return json({ error: 'Missing Authorization header' }, 401);

  const url = Deno.env.get('SUPABASE_URL')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

  // Who's writing comes from their own JWT, never from the request body.
  const callerClient = createClient(url, anonKey, { global: { headers: { Authorization: authHeader } } });
  const { data: { user }, error: userError } = await callerClient.auth.getUser();
  if (userError || !user) return json({ error: 'Unauthorized' }, 401);

  let message = '';
  let screenshot: string | null = null;
  try {
    const body = await req.json();
    message = typeof body?.message === 'string' ? body.message.trim() : '';
    if (typeof body?.screenshot === 'string' && body.screenshot) screenshot = body.screenshot;
  } catch { /* falls through to the empty check */ }
  if (!message) return json({ error: 'Write a message first.' }, 400);
  if (message.length > MAX_LENGTH) return json({ error: `Keep it under ${MAX_LENGTH} characters.` }, 400);
  if (screenshot && screenshot.length > MAX_SCREENSHOT_CHARS) return json({ error: 'That screenshot is too big. Try a smaller one.' }, 400);

  const admin = createClient(url, serviceRoleKey);
  const { data: row, error: insertError } = await admin.from('support_messages')
    .insert({ user_id: user.id, message }).select('id').single();
  if (insertError) return json({ error: insertError.message }, 500);

  const { data: profile } = await admin.from('profiles').select('display_name, username').eq('id', user.id).maybeSingle();
  const name = profile?.display_name || 'Someone';
  const handle = profile?.username ? ` (@${profile.username})` : '';

  const apiKey = Deno.env.get('RESEND_API_KEY');
  const to = Deno.env.get('CONTACT_TO_EMAIL');
  if (apiKey && to) {
    const from = Deno.env.get('CONTACT_FROM_EMAIL') || 'Tab Rat <onboarding@resend.dev>';
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        from,
        to: [to],
        ...(user.email ? { reply_to: user.email } : {}),
        subject: `Tab Rat: message from ${name}${handle}`,
        text: `${message}\n\n— ${name}${handle}${user.email ? `, ${user.email}` : ''}`,
        html: `<p style="white-space:pre-wrap">${escapeHtml(message)}</p><p style="color:#888">— ${escapeHtml(name + handle)}${user.email ? `, ${escapeHtml(user.email)}` : ''}</p>`,
        ...(screenshot ? { attachments: [{ filename: 'screenshot.jpg', content: screenshot }] } : {}),
      }),
    });
    if (res.ok) await admin.from('support_messages').update({ emailed: true }).eq('id', row.id);
    else console.error('Resend failed', res.status, await res.text());
  } else {
    console.error('contact: RESEND_API_KEY or CONTACT_TO_EMAIL not set; message saved only');
  }

  // The message is saved either way, so the sender is told it went through.
  return json({ ok: true });
});
