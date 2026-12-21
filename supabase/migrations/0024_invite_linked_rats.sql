-- Adding a real rat to a bill, trip or home invites them: they become a member (so it shows up in their
-- app on the next pull, exactly as if they'd entered its join code), a line goes on their Activity
-- page, and each phone they're signed in on gets a notification.
--
-- It happens here, in a trigger, rather than in the app, because the app only ever queues the row
-- (src/lib/outbox.ts): the save reaches the server when it reaches it, perhaps minutes later after a
-- signal drop, and the invite has to follow the row, not the tap. A bill is first written when Split
-- is pressed (saveSplit, on the summary) and a trip or home when it's saved, so that is when the
-- invite goes out. Anyone linked to it later (an edit, a rat added afterwards) is invited the same way:
-- only accounts newly linked by that write are, so saving the same bill again sends nothing.
--
-- Nothing here may stop the save it rides on: every step is wrapped, and a failure is a warning in
-- the logs and a missed invite, never a lost bill.

-- Where each signed-in phone can be reached. A phone holds one address; signing in as someone else
-- moves it to them, which is why it's written through register_push_token and not by a plain upsert
-- (that would let anyone claim an address another account already holds).
create table if not exists public.push_tokens (
  token text primary key check (token ~ '^Expo(nent)?PushToken\[[^]\s]{1,200}\]$'),
  user_id uuid not null references auth.users(id) on delete cascade,
  updated_at timestamptz not null default now()
);
create index if not exists push_tokens_user on public.push_tokens (user_id);

alter table public.push_tokens enable row level security;
create policy "push_tokens: read own" on public.push_tokens for select to authenticated using (user_id = auth.uid());
create policy "push_tokens: delete own" on public.push_tokens for delete to authenticated using (user_id = auth.uid());

create or replace function public.register_push_token(t text)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.push_tokens (token, user_id) values (t, auth.uid())
  on conflict (token) do update set user_id = excluded.user_id, updated_at = now()
  where auth.uid() is not null;
$$;
revoke execute on function public.register_push_token(text) from public, anon;
grant execute on function public.register_push_token(text) to authenticated;

-- The Activity line is a reminder row of its own kind: same table, same delivery (pullReminders), so
-- the invitee's app needs nothing new to receive it. An invite is about no amount.
alter table public.reminders drop constraint if exists reminders_about_check;
alter table public.reminders add constraint reminders_about_check check (about in ('settle', 'pay_info', 'invite'));
alter table public.reminders drop constraint if exists reminders_amount_check;
alter table public.reminders add constraint reminders_amount_check check (amount > 0 or about = 'invite');

-- Sending the notification: an http call out of the database, made after the transaction commits.
create extension if not exists pg_net with schema extensions;

-- Makes each account in `invitees` a member of the bill/trip/home, logs it for them and tells their
-- phones. The caller has already left out anyone who's on it.
create or replace function public.invite_accounts(p_kind text, p_id text, p_name text, invitees uuid[])
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  inviter uuid := auth.uid();
  inviter_name text;
  invitee uuid;
  added uuid[] := '{}';
  noun text := case p_kind when 'bill' then 'bill' when 'trip' then 'trip' else 'home' end;
  item text := coalesce(nullif(trim(p_name), ''), case p_kind when 'bill' then 'a bill' else 'a ' || noun end);
  messages jsonb;
begin
  -- Only someone acting in the app invites anyone (a service-role write has no inviter to name).
  if inviter is null or invitees is null then return; end if;
  select coalesce(nullif(trim(display_name), ''), 'A rat') into inviter_name from public.profiles where id = inviter;
  inviter_name := coalesce(inviter_name, 'A rat');

  foreach invitee in array invitees loop
    if invitee = inviter then continue; end if;
    begin
      if p_kind = 'bill' then
        insert into public.bill_members (bill_id, user_id) values (p_id, invitee) on conflict do nothing;
      elsif p_kind = 'trip' then
        insert into public.trip_members (trip_id, user_id) values (p_id, invitee) on conflict do nothing;
      else
        insert into public.home_members (home_id, user_id) values (p_id, invitee) on conflict do nothing;
      end if;
      insert into public.reminders (from_user, to_user, kind, item_id, item_name, from_name, amount, currency, about)
      values (inviter, invitee, p_kind, p_id, left(item, 200), left(inviter_name, 100), 0, '', 'invite');
      added := added || invitee;
    exception when others then
      raise warning 'invite to % % for % failed: %', p_kind, p_id, invitee, sqlerrm;
    end;
  end loop;

  if cardinality(added) = 0 then return; end if;
  begin
    select jsonb_agg(jsonb_build_object(
      'to', t.token, 'sound', 'default',
      'title', item,
      'body', inviter_name || ' added you to this ' || noun || ' on Tab Rat',
      'data', jsonb_build_object('kind', p_kind, 'id', p_id)
    )) into messages
    from public.push_tokens t where t.user_id = any(added);
    if messages is not null then
      perform net.http_post(
        url := 'https://exp.host/--/api/v2/push/send',
        body := messages,
        headers := '{"content-type": "application/json", "accept": "application/json"}'::jsonb
      );
    end if;
  exception when others then
    raise warning 'invite notification for % % not sent: %', p_kind, p_id, sqlerrm;
  end;
end;
$$;
revoke execute on function public.invite_accounts(text, text, text, uuid[]) from public, anon, authenticated;

-- The accounts a write newly links. A bill keeps each rat's account on its full_people entry
-- (Person.userId); a trip or home keeps a name → account map in person_links.
create or replace function public.linked_ids(people jsonb)
returns uuid[]
language sql
immutable
as $$
  select coalesce(array_agg(distinct (p ->> 'userId')::uuid), '{}')
  from jsonb_array_elements(case when jsonb_typeof(people) = 'array' then people else '[]'::jsonb end) p
  where (p ->> 'userId') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
$$;

create or replace function public.link_ids(links jsonb)
returns uuid[]
language sql
immutable
as $$
  select coalesce(array_agg(distinct l.value::uuid), '{}')
  from jsonb_each_text(case when jsonb_typeof(links) = 'object' then links else '{}'::jsonb end) l
  where l.value ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
$$;

create or replace function public.invite_newly_linked()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  now_linked uuid[];
  was_linked uuid[] := '{}';
  fresh uuid[];
  kind text;
  item_name text;
begin
  begin
    if tg_table_name = 'split_records' then
      -- Only a bill of its own: an expense in a trip or home is shared through the group.
      if new.trip_id is not null or new.home_id is not null then return null; end if;
      kind := 'bill';
      item_name := new.restaurant_name;
      now_linked := public.linked_ids(new.full_people);
      if tg_op = 'UPDATE' then was_linked := public.linked_ids(old.full_people); end if;
    else
      kind := case tg_table_name when 'trips' then 'trip' else 'home' end;
      item_name := new.name;
      now_linked := public.link_ids(new.person_links);
      if tg_op = 'UPDATE' then was_linked := public.link_ids(old.person_links); end if;
    end if;

    select coalesce(array_agg(u), '{}') into fresh
    from unnest(now_linked) u
    where u <> all(was_linked)
      and u <> new.user_id
      and not (
        (kind = 'bill' and public.is_bill_member(new.id, u))
        or (kind = 'trip' and public.is_trip_member(new.id, u))
        or (kind = 'home' and public.is_home_member(new.id, u))
      );

    if cardinality(fresh) > 0 then perform public.invite_accounts(kind, new.id, item_name, fresh); end if;
  exception when others then
    raise warning 'inviting linked rats on % % failed: %', tg_table_name, new.id, sqlerrm;
  end;
  return null;
end;
$$;

drop trigger if exists invite_newly_linked on public.split_records;
create trigger invite_newly_linked after insert or update of full_people, trip_id, home_id on public.split_records
  for each row execute function public.invite_newly_linked();
drop trigger if exists invite_newly_linked on public.trips;
create trigger invite_newly_linked after insert or update of person_links on public.trips
  for each row execute function public.invite_newly_linked();
drop trigger if exists invite_newly_linked on public.homes;
create trigger invite_newly_linked after insert or update of person_links on public.homes
  for each row execute function public.invite_newly_linked();
