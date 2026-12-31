-- Remind me: the other half of 0045. Tab Rat reminds you about what you owe, with an auto_nudges row from you to
-- yourself (`from_name` is who you owe, so the wording is the same as a nudge from them). On unless turned off.
alter table public.profiles add column if not exists auto_remind_me boolean not null default true;

-- As 0035, but you can set one up for yourself.
drop policy if exists "auto_nudges: set up for someone you split with" on public.auto_nudges;
create policy "auto_nudges: set up for someone you split with" on public.auto_nudges for insert to authenticated
  with check (from_user = auth.uid() and public.can_nudge(kind, item_id, to_user));

-- Each setting turned off drops its own rows: the ones to other rats, or the ones to yourself.
create or replace function public.stop_auto_nudges()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.auto_remind and not new.auto_remind then
    delete from public.auto_nudges where from_user = new.id and to_user <> new.id;
  end if;
  if old.auto_remind_me and not new.auto_remind_me then
    delete from public.auto_nudges where from_user = new.id and to_user = new.id;
  end if;
  return new;
end;
$$;
revoke execute on function public.stop_auto_nudges() from public, anon, authenticated;

drop trigger if exists stop_auto_nudges on public.profiles;
create trigger stop_auto_nudges after update of auto_remind, auto_remind_me on public.profiles
  for each row execute function public.stop_auto_nudges();

-- As 0035, except your own reminder stands aside while the rat you owe has Tab Rat reminding you about the same thing.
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
    if n.from_user = n.to_user and exists (select 1 from public.auto_nudges o
        where o.to_user = n.to_user and o.from_user <> n.to_user and o.kind = n.kind and o.item_id = n.item_id) then
      update public.auto_nudges set next_at = next_at + interval '7 days' where id = n.id;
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
