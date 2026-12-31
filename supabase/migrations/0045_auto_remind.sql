-- "Remind them for me" is one setting for the account now, on unless turned off, rather than a switch per debt: the app
-- sets up an auto_nudges row (0035) for every debt owed to someone who has it on.
alter table public.profiles add column if not exists auto_remind boolean not null default true;

-- Turned off, everything being chased for them stops at once, whichever phone it was turned off on.
create or replace function public.stop_auto_nudges()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.auto_nudges where from_user = new.id;
  return new;
end;
$$;
revoke execute on function public.stop_auto_nudges() from public, anon, authenticated;

drop trigger if exists stop_auto_nudges on public.profiles;
create trigger stop_auto_nudges after update of auto_remind on public.profiles
  for each row when (old.auto_remind and not new.auto_remind) execute function public.stop_auto_nudges();
