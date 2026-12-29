-- Notifications: each account chooses which pushes it gets (Account → Notifications in the app).
--   notify_invites — "<name> added you to this bill/trip/home" (sent by invite_accounts below)
--   notify_scan    — "Your receipt is ready" (the app only leaves its push address on a scan when this is on)
-- Off still logs the invite on Activity; it only stops the phone buzzing.
alter table public.profiles add column if not exists notify_invites boolean not null default true;
alter table public.profiles add column if not exists notify_scan boolean not null default true;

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
    from public.push_tokens t
    left join public.profiles p on p.id = t.user_id
    -- Someone who turned invite notifications off (Account → Notifications) still gets the invite, on Activity.
    where t.user_id = any(added) and coalesce(p.notify_invites, true);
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
