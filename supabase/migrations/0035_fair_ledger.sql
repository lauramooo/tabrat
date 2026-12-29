-- A fairer ledger: the fixes for the usual complaints about bill-splitting apps.
--
--   simplify          a trip/home's "Simplify debts" switch (on = fewest payments; off = pair by pair)
--   method            a payment made outside a pay app: cash, some other way, or let go (forgiven)
--   via_link          a payment someone said they made from the view-only web link: it waits for the
--                     person paid to confirm it in the app before it counts
--   revisions         an expense's edit history ("Total $84 → $92"), shown under it
--   disputes          "I didn't have this" flags on an expense; any open one pauses auto-nudges for its group
--   share_token       a view-only web link (docs/view.html) for friends without the app; off until turned on
--   auto_nudges       reminders Tab Rat sends for you: weekly, at most three, paused by the person who owes
--   notify_nudges     whether a nudge buzzes your phone (it always lands on Activity)

alter table public.trips add column if not exists simplify boolean not null default true;
alter table public.homes add column if not exists simplify boolean not null default true;

alter table public.trips add column if not exists share_token text;
alter table public.homes add column if not exists share_token text;
alter table public.split_records add column if not exists share_token text;
create unique index if not exists trips_share_token_idx on public.trips (share_token);
create unique index if not exists homes_share_token_idx on public.homes (share_token);
create unique index if not exists split_records_share_token_idx on public.split_records (share_token);

alter table public.split_records add column if not exists revisions jsonb;
alter table public.split_records add column if not exists disputes jsonb;

alter table public.trip_payments add column if not exists method text check (method in ('cash', 'other', 'forgiven'));
alter table public.home_payments add column if not exists method text check (method in ('cash', 'other', 'forgiven'));
alter table public.trip_payments add column if not exists via_link boolean not null default false;
alter table public.home_payments add column if not exists via_link boolean not null default false;

alter table public.profiles add column if not exists notify_nudges boolean not null default true;

-- A reminder Tab Rat sent on someone's behalf reads differently on Activity and in the push.
alter table public.reminders drop constraint if exists reminders_about_check;
alter table public.reminders add constraint reminders_about_check check (about in ('settle', 'pay_info', 'invite', 'auto'));

-- ── Share links ────────────────────────────────────────────────────────────────────────────────────

-- Turns a trip/home/bill's view-only link on (handing back its token) or off (null). Only for someone on it.
-- A link that's turned off and on again gets a new token, so an old link stays dead.
create or replace function public.set_share_link(p_kind text, p_id text, p_on boolean)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  token text := case when p_on
    then translate(rtrim(encode(gen_random_bytes(18), 'base64'), '='), '+/', '-_')
    else null end;
begin
  if p_kind = 'trip' then
    if not public.is_trip_member(p_id, auth.uid()) then raise exception 'Not on this trip'; end if;
    update public.trips set share_token = coalesce(case when p_on then share_token end, token) where id = p_id returning share_token into token;
  elsif p_kind = 'home' then
    if not public.is_home_member(p_id, auth.uid()) then raise exception 'Not in this home'; end if;
    update public.homes set share_token = coalesce(case when p_on then share_token end, token) where id = p_id returning share_token into token;
  elsif p_kind = 'bill' then
    if not public.is_bill_member(p_id, auth.uid()) then raise exception 'Not on this bill'; end if;
    update public.split_records set share_token = coalesce(case when p_on then share_token end, token) where id = p_id returning share_token into token;
  else
    raise exception 'Unknown kind';
  end if;
  return token;
end;
$$;
revoke execute on function public.set_share_link(text, text, boolean) from public, anon;
grant execute on function public.set_share_link(text, text, boolean) to authenticated;

-- An expense as the web page shows it: names and amounts only — no account ids, photos or codes.
create or replace function public.shared_expense(r public.split_records)
returns jsonb
language sql
stable
set search_path = public
as $$
  select jsonb_build_object(
    'id', r.id, 'name', r.restaurant_name, 'date', r.date, 'receipt_date', r.receipt_date,
    'receipt_end_date', r.receipt_end_date, 'total', r.total, 'currency', r.currency,
    'paid_by_name', r.paid_by_name, 'payers', r.payers, 'category', r.expense_category,
    'people', to_jsonb(r.people),
    'full_people', (select jsonb_agg(jsonb_build_object('id', p->>'id', 'name', p->>'name')) from jsonb_array_elements(coalesce(r.full_people, '[]'::jsonb)) p),
    'person_amounts', r.person_amounts, 'payment_statuses', r.payment_statuses,
    'items', (select jsonb_agg(jsonb_build_object('name', i->>'name', 'price', i->'price', 'quantity', i->'quantity', 'assignedTo', i->'assignedTo')) from jsonb_array_elements(coalesce(r.items, '[]'::jsonb)) i),
    'tax', r.tax, 'tip', r.tip, 'extra_charges', r.extra_charges,
    'disputes', r.disputes
  );
$$;
revoke execute on function public.shared_expense(public.split_records) from public, anon, authenticated;

-- What a share link opens, for anyone holding it (signed in or not). Nothing comes back for a link that's off.
create or replace function public.view_shared(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  t public.trips;
  h public.homes;
  b public.split_records;
begin
  if p_token is null or length(p_token) < 16 then return null; end if;
  select * into t from public.trips where share_token = p_token;
  if found then
    return jsonb_build_object(
      'kind', 'trip', 'name', t.name, 'currency', coalesce(t.currency, 'USD'), 'simplify', t.simplify,
      'people', to_jsonb(coalesce(t.people, '{}')), 'start_date', t.start_date, 'end_date', t.end_date,
      'expenses', coalesce((select jsonb_agg(public.shared_expense(r) order by r.date) from public.split_records r where r.trip_id = t.id), '[]'::jsonb),
      'payments', coalesce((select jsonb_agg(jsonb_build_object('from', p.from_name, 'to', p.to_name, 'amount', p.amount, 'date', p.date, 'method', p.method, 'pending', p.via_link and not p.confirmed) order by p.date)
        from public.trip_payments p where p.trip_id = t.id and p.id not like 'bill:%'), '[]'::jsonb)
    );
  end if;
  select * into h from public.homes where share_token = p_token;
  if found then
    return jsonb_build_object(
      'kind', 'home', 'name', h.name, 'currency', coalesce(h.currency, 'USD'), 'simplify', h.simplify,
      'people', to_jsonb(coalesce(h.members, '{}')),
      'expenses', coalesce((select jsonb_agg(public.shared_expense(r) order by r.date) from public.split_records r where r.home_id = h.id), '[]'::jsonb),
      'payments', coalesce((select jsonb_agg(jsonb_build_object('from', p.from_name, 'to', p.to_name, 'amount', p.amount, 'date', p.date, 'method', p.method, 'pending', p.via_link and not p.confirmed) order by p.date)
        from public.home_payments p where p.home_id = h.id and p.id not like 'bill:%'), '[]'::jsonb)
    );
  end if;
  select * into b from public.split_records where share_token = p_token;
  if found then
    return jsonb_build_object('kind', 'bill', 'name', b.restaurant_name, 'currency', coalesce(b.currency, 'USD'),
      'people', to_jsonb(b.people), 'expenses', jsonb_build_array(public.shared_expense(b)), 'payments', '[]'::jsonb);
  end if;
  return null;
end;
$$;
revoke execute on function public.view_shared(text) from public;
grant execute on function public.view_shared(text) to anon, authenticated;

-- "I paid" from the web link: recorded as waiting, and only counted once the person paid confirms it in the app.
-- Capped so a leaked link can't flood a group.
create or replace function public.guest_mark_paid(p_token text, p_from text, p_to text, p_amount numeric)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  t public.trips;
  h public.homes;
  v_amount numeric := round(p_amount, 2);
begin
  if p_token is null or length(p_token) < 16 then raise exception 'Link not found'; end if;
  if v_amount is null or v_amount <= 0 or v_amount > 1000000 then raise exception 'Enter an amount'; end if;
  if p_from is null or p_to is null or p_from = p_to then raise exception 'Pick who paid whom'; end if;
  select * into t from public.trips where share_token = p_token;
  if found then
    if not (p_from = any(t.people) and p_to = any(t.people)) then raise exception 'Not on this trip'; end if;
    if (select count(*) from public.trip_payments where trip_id = t.id and via_link and not confirmed) >= 20 then
      raise exception 'Too many payments waiting to be confirmed';
    end if;
    insert into public.trip_payments (id, user_id, trip_id, from_name, to_name, amount, date, recorded_by, confirmed, via_link)
    values ('link-' || gen_random_uuid(), t.user_id, t.id, left(p_from, 100), left(p_to, 100), v_amount, to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), left(p_from, 100), false, true);
    return;
  end if;
  select * into h from public.homes where share_token = p_token;
  if found then
    if not (p_from = any(h.members) and p_to = any(h.members)) then raise exception 'Not in this home'; end if;
    if (select count(*) from public.home_payments where home_id = h.id and via_link and not confirmed) >= 20 then
      raise exception 'Too many payments waiting to be confirmed';
    end if;
    insert into public.home_payments (id, user_id, home_id, from_name, to_name, amount, date, recorded_by, confirmed, via_link)
    values ('link-' || gen_random_uuid(), h.user_id, h.id, left(p_from, 100), left(p_to, 100), v_amount, to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), left(p_from, 100), false, true);
    return;
  end if;
  raise exception 'Link not found';
end;
$$;
revoke execute on function public.guest_mark_paid(text, text, text, numeric) from public;
grant execute on function public.guest_mark_paid(text, text, text, numeric) to anon, authenticated;

-- ── Auto-nudges ────────────────────────────────────────────────────────────────────────────────────

-- Whether `p_to` is someone the caller splits this trip/home/bill with — the same test as sending a reminder by hand.
create or replace function public.can_nudge(p_kind text, p_item text, p_to uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case p_kind
    when 'trip' then public.is_trip_member(p_item, auth.uid()) and (
      public.is_trip_member(p_item, p_to)
      or exists (select 1 from public.trips t, jsonb_each_text(t.person_links) l where t.id = p_item and l.value = p_to::text))
    when 'home' then public.is_home_member(p_item, auth.uid()) and (
      public.is_home_member(p_item, p_to)
      or exists (select 1 from public.homes h, jsonb_each_text(h.person_links) l where h.id = p_item and l.value = p_to::text))
    when 'bill' then public.is_bill_member(p_item, auth.uid()) and (
      public.is_bill_member(p_item, p_to)
      or exists (select 1 from public.split_records b where b.id = p_item and b.full_people @> jsonb_build_array(jsonb_build_object('userId', p_to::text)))
      or exists (select 1 from public.friends f where f.user_id = auth.uid() and f.linked_user_id = p_to))
    else false end;
$$;

-- One row per debt someone asked Tab Rat to chase. The app keeps `amount` current and deletes the row once the
-- debt's gone (either side's app may); the job below sends at most `max_sends`, a week apart, at the local time
-- of day the app picked for `next_at` — so never at night.
create table if not exists public.auto_nudges (
  id uuid primary key default gen_random_uuid(),
  from_user uuid not null default auth.uid() references auth.users(id) on delete cascade,
  to_user uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('trip', 'home', 'bill')),
  item_id text not null,
  item_name text not null check (length(item_name) <= 200),
  from_name text not null check (length(from_name) <= 100),
  amount numeric not null check (amount > 0),
  currency text not null check (length(currency) <= 8),
  next_at timestamptz not null,
  sent_count integer not null default 0,
  max_sends integer not null default 3 check (max_sends between 1 and 6),
  -- Set by the person who owes: "waiting for payday" (a date) or a snooze.
  paused_until timestamptz,
  paused_reason text check (paused_reason in ('payday', 'snooze')),
  created_at timestamptz not null default now(),
  unique (from_user, to_user, kind, item_id)
);
create index if not exists auto_nudges_due on public.auto_nudges (next_at);
create index if not exists auto_nudges_to_user on public.auto_nudges (to_user);

alter table public.auto_nudges enable row level security;
drop policy if exists "auto_nudges: read own" on public.auto_nudges;
create policy "auto_nudges: read own" on public.auto_nudges for select to authenticated
  using (from_user = auth.uid() or to_user = auth.uid());
drop policy if exists "auto_nudges: set up for someone you split with" on public.auto_nudges;
create policy "auto_nudges: set up for someone you split with" on public.auto_nudges for insert to authenticated
  with check (from_user = auth.uid() and to_user <> auth.uid() and public.can_nudge(kind, item_id, to_user));
drop policy if exists "auto_nudges: change own" on public.auto_nudges;
create policy "auto_nudges: change own" on public.auto_nudges for update to authenticated
  using (from_user = auth.uid()) with check (from_user = auth.uid());
-- Either side can end it: the one who asked, or the one who paid.
drop policy if exists "auto_nudges: stop" on public.auto_nudges;
create policy "auto_nudges: stop" on public.auto_nudges for delete to authenticated
  using (from_user = auth.uid() or to_user = auth.uid());

-- The person who owes holds off the nudges about one trip/home/bill: until payday, for a while, or (null) not any more.
create or replace function public.pause_nudges(p_kind text, p_item text, p_until timestamptz, p_reason text)
returns void
language sql
security definer
set search_path = public
as $$
  update public.auto_nudges
  set paused_until = p_until, paused_reason = case when p_until is null then null else p_reason end
  where to_user = auth.uid() and kind = p_kind and item_id = p_item;
$$;
revoke execute on function public.pause_nudges(text, text, timestamptz, text) from public, anon;
grant execute on function public.pause_nudges(text, text, timestamptz, text) to authenticated;

-- An open "I didn't have this" anywhere on the trip/home/bill: nothing is chased until it's sorted.
create or replace function public.has_open_dispute(p_kind text, p_item text)
returns boolean
language sql
stable
set search_path = public
as $$
  select exists (
    select 1 from public.split_records r
    where jsonb_array_length(coalesce(r.disputes, '[]'::jsonb)) > 0
      and case p_kind when 'trip' then r.trip_id = p_item when 'home' then r.home_id = p_item else r.id = p_item end
  );
$$;

-- Sends every auto-nudge that's due (run by pg_cron every 15 minutes). Each becomes an ordinary reminder row,
-- so it lands on Activity like one sent by hand and the push trigger below buzzes the phone.
create or replace function public.send_due_nudges()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  n public.auto_nudges;
  sent integer := 0;
begin
  for n in
    select * from public.auto_nudges a
    where a.next_at <= now() and a.sent_count < a.max_sends
      and (a.paused_until is null or a.paused_until <= now())
    for update skip locked
  loop
    -- Held, not spent: a dispute or a pause pushes it on a day instead of using up one of the sends.
    if public.has_open_dispute(n.kind, n.item_id) then
      update public.auto_nudges set next_at = next_at + interval '1 day' where id = n.id;
      continue;
    end if;
    insert into public.reminders (from_user, to_user, kind, item_id, item_name, from_name, amount, currency, about)
    values (n.from_user, n.to_user, n.kind, n.item_id, n.item_name, n.from_name, n.amount, n.currency, 'auto');
    -- Keeps the local time of day: a week on from when it was due, however late the job ran.
    update public.auto_nudges
    set sent_count = sent_count + 1,
        next_at = next_at + interval '7 days' * greatest(1, ceil(extract(epoch from (now() - next_at)) / (7 * 86400))::integer),
        paused_until = null, paused_reason = null
    where id = n.id;
    sent := sent + 1;
  end loop;
  return sent;
end;
$$;
revoke execute on function public.send_due_nudges() from public, anon, authenticated;

-- ── Nudge pushes ───────────────────────────────────────────────────────────────────────────────────

-- "$" for the usual currencies, else the code: enough for a one-line push.
create or replace function public.money_text(amount numeric, currency text)
returns text
language sql
immutable
as $$
  select case upper(coalesce(currency, ''))
    when 'USD' then '$' when 'CAD' then '$' when 'AUD' then '$' when 'NZD' then '$'
    when 'EUR' then '€' when 'GBP' then '£' when 'JPY' then '¥' when 'INR' then '₹' when 'KRW' then '₩'
    else upper(coalesce(currency, '')) || ' ' end
    || case when upper(coalesce(currency, '')) in ('JPY', 'KRW') then to_char(round(amount), 'FM999G999G990') else to_char(amount, 'FM999G999G990D00') end;
$$;

-- A nudge (by hand or by Tab Rat) buzzes the phone of whoever owes — unless they turned nudges off, paused them
-- for this group, or were already nudged about it in the last 20 hours (it still lands on Activity either way).
create or replace function public.push_nudge()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  messages jsonb;
begin
  if new.about not in ('settle', 'auto') then return new; end if;
  if exists (select 1 from public.reminders r where r.id <> new.id and r.to_user = new.to_user and r.kind = new.kind
      and r.item_id = new.item_id and r.about in ('settle', 'auto') and r.created_at > now() - interval '20 hours') then
    return new;
  end if;
  if exists (select 1 from public.auto_nudges a where a.to_user = new.to_user and a.kind = new.kind and a.item_id = new.item_id
      and a.paused_until > now()) then
    return new;
  end if;
  begin
    select jsonb_agg(jsonb_build_object(
      'to', t.token, 'sound', 'default',
      'title', new.item_name,
      'body', case new.about
        when 'auto' then 'A friendly nudge from Tab Rat: ' || public.money_text(new.amount, new.currency) || ' to ' || new.from_name || ' whenever you can'
        else new.from_name || ' nudged you about ' || public.money_text(new.amount, new.currency) end,
      'data', jsonb_build_object('kind', new.kind, 'id', new.item_id)
    )) into messages
    from public.push_tokens t
    left join public.profiles p on p.id = t.user_id
    where t.user_id = new.to_user and coalesce(p.notify_nudges, true);
    if messages is not null then
      perform net.http_post(
        url := 'https://exp.host/--/api/v2/push/send',
        body := messages,
        headers := '{"content-type": "application/json", "accept": "application/json"}'::jsonb
      );
    end if;
  exception when others then
    raise warning 'nudge notification % not sent: %', new.id, sqlerrm;
  end;
  return new;
end;
$$;
drop trigger if exists push_nudge on public.reminders;
create trigger push_nudge after insert on public.reminders for each row execute function public.push_nudge();

-- ── Schedule + realtime ────────────────────────────────────────────────────────────────────────────

create extension if not exists pg_cron;
select cron.unschedule(jobid) from cron.job where jobname = 'send-due-nudges';
select cron.schedule('send-due-nudges', '*/15 * * * *', $$select public.send_due_nudges()$$);

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'auto_nudges') then
    alter publication supabase_realtime add table public.auto_nudges;
  end if;
end $$;
