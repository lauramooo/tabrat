-- The app calls a bill a "tab" everywhere it's worded, so the words the server sends say so too: the invite push
-- ("<name> added you to this tab on Tab Rat", "a tab" when it has no name) and the view-only link's not-a-member
-- error. Only the wording changes; the kind stays 'bill' in the data.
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
  noun text := case p_kind when 'bill' then 'tab' when 'trip' then 'trip' else 'home' end;
  item text := coalesce(nullif(trim(p_name), ''), case p_kind when 'bill' then 'a tab' else 'a ' || noun end);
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

create or replace function public.set_share_link(p_kind text, p_id text, p_on boolean)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  token text := case when p_on then translate(rtrim(encode(gen_random_bytes(18), 'base64'), '='), '+/', '-_') else null end;
begin
  if p_kind = 'trip' then
    if not public.is_trip_member(p_id, auth.uid()) then raise exception 'Not on this trip'; end if;
    update public.trips set share_token = coalesce(case when p_on then share_token end, token) where id = p_id returning share_token into token;
  elsif p_kind = 'home' then
    if not public.is_home_member(p_id, auth.uid()) then raise exception 'Not in this home'; end if;
    update public.homes set share_token = coalesce(case when p_on then share_token end, token) where id = p_id returning share_token into token;
  elsif p_kind = 'bill' then
    if not public.is_bill_member(p_id, auth.uid()) then raise exception 'Not on this tab'; end if;
    update public.split_records set share_token = coalesce(case when p_on then share_token end, token) where id = p_id returning share_token into token;
  else
    raise exception 'Unknown kind';
  end if;
  return token;
end;
$$;
