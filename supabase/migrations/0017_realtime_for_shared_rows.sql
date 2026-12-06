-- Realtime for the rows a group shares, so a housemate's expense or settle-up payment shows up
-- while the app is open instead of waiting for the next time it's brought to the foreground.
--
-- RLS applies to these events exactly as it does to a select (see is_trip_member/is_home_member in
-- 0004_join_codes_and_sharing.sql), so an account only ever hears about rows it can already read —
-- no new access is granted here, only a notification channel for access that already exists.
--
-- The client treats these events as a hint to re-pull rather than as data (src/lib/authSync.ts), so
-- if this migration hasn't been applied the app is simply back to pulling on foreground and on
-- opening a group. Nothing breaks; live updates just don't arrive.
--
-- Idempotent: safe to re-run, and safe on a project where a table was already added by hand.

do $$
declare
  t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;

  foreach t in array array['trips', 'homes', 'split_records', 'trip_payments', 'home_payments']
  loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;

    -- A delete event carries only the primary key unless the whole old row is replicated — and
    -- without the row there's nothing for RLS to check a subscriber against, so deletes would be
    -- dropped rather than delivered. These tables are small per user; full row images are cheap.
    execute format('alter table public.%I replica identity full', t);
  end loop;
end $$;
