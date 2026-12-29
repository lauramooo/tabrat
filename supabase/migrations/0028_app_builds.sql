-- app_builds: the newest build of the app for each platform, so an older install can say a new one is out.
-- An `eas update` reaches an installed build by itself (the app prompts to restart into it), but a new
-- build (native changes, new fingerprint) can't arrive that way: the app reads this row on open and on
-- foreground, and if its own build number is lower it asks to update from TestFlight (or store_url).
-- Written by hand after a build is added to the testers' group, never by the app:
--   update public.app_builds set build_number = <n>, updated_at = now() where platform = 'ios';
create table public.app_builds (
  platform text primary key check (platform in ('ios', 'android')),
  build_number integer not null,
  -- Where "Update" goes. Unset on iOS means the app's page in TestFlight; Android needs one to prompt.
  store_url text,
  updated_at timestamptz not null default now()
);

alter table public.app_builds enable row level security;

-- Readable before sign-in too: a build that fixes signing in should still be able to say so.
create policy "app_builds readable by everyone" on public.app_builds
  for select to anon, authenticated using (true);

grant select on public.app_builds to anon, authenticated;
