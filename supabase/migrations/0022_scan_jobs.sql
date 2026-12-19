-- A receipt scan that outlives the screen that started it.
--
-- Until now a scan lived only in the open connection between the phone and the scan function. Leave
-- the app mid-scan and iOS cuts that connection; the app then started the whole read again in the
-- background — paying for it twice — or, if that failed too, a third time on coming back.
--
-- Now the app names each scan with an id it makes up, and the `read-receipt` function writes that
-- scan's outcome here whether or not anyone is still listening. Back in the app, the answer is
-- collected from this table instead of being asked for again.
--
-- A row is one scan: `reading` while it's under way, then `done` with the finished receipt in
-- `result` ({ receipt, ok, why } — what the function would have sent), or `failed` with the reason.
-- `cancelled` is the app saying it no longer wants the answer (the scan was cancelled, or the photo
-- is being read again turned level), so the function can skip the costly second read.
-- Rows are private to the account that started them, and the function clears that account's rows
-- older than a day each time it runs: a scan's answer is only ever wanted for the next minute or two.
--
-- Not added to the realtime publication on purpose — nobody else ever sees these rows, and the app
-- asks for its own when it comes back to the foreground.

create table if not exists public.scan_jobs (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  status text not null default 'reading' check (status in ('reading', 'done', 'failed', 'cancelled')),
  result jsonb,
  error text,
  created_at timestamptz not null default now()
);

create index if not exists scan_jobs_user_created on public.scan_jobs (user_id, created_at);

alter table public.scan_jobs enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'scan_jobs' and policyname = 'scan_jobs: read own') then
    create policy "scan_jobs: read own" on public.scan_jobs for select to authenticated using (user_id = auth.uid());
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'scan_jobs' and policyname = 'scan_jobs: insert own') then
    create policy "scan_jobs: insert own" on public.scan_jobs for insert to authenticated with check (user_id = auth.uid());
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'scan_jobs' and policyname = 'scan_jobs: update own') then
    create policy "scan_jobs: update own" on public.scan_jobs for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'scan_jobs' and policyname = 'scan_jobs: delete own') then
    create policy "scan_jobs: delete own" on public.scan_jobs for delete to authenticated using (user_id = auth.uid());
  end if;
end $$;
