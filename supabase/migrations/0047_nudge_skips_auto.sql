-- A nudge sent by hand stands in for Tab Rat's next one about the same debt when that was due within the week: it's
-- skipped, and counts as one of its three. So does their own Remind me (0046), so nobody hears about it twice.
-- (Half a day over the week: a new one is due at 11am a week on, which can be up to 7 days and 11 hours away.)
create or replace function public.skip_auto_nudge()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.auto_nudges
  set next_at = next_at + interval '7 days', sent_count = sent_count + 1
  where to_user = new.to_user and from_user in (new.from_user, new.to_user)
    and kind = new.kind and item_id = new.item_id
    and sent_count < max_sends and next_at <= now() + interval '7 days 12 hours';
  return new;
end;
$$;
revoke execute on function public.skip_auto_nudge() from public, anon, authenticated;

drop trigger if exists skip_auto_nudge on public.reminders;
create trigger skip_auto_nudge after insert on public.reminders
  for each row when (new.about = 'settle') execute function public.skip_auto_nudge();
