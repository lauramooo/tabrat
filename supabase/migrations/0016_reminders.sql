-- "You owe me" reminders: one row per debt, written by the person owed and read by the person who
-- owes, whose app turns it into a line on their Activity page.
create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  from_user uuid not null default auth.uid() references auth.users(id) on delete cascade,
  to_user uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('trip', 'home', 'bill')),
  item_id text not null,
  item_name text not null check (length(item_name) <= 200),
  from_name text not null check (length(from_name) <= 100),
  amount numeric not null check (amount > 0),
  currency text not null check (length(currency) <= 8),
  created_at timestamptz not null default now()
);

create index reminders_to_user on public.reminders (to_user, created_at);

alter table public.reminders enable row level security;

create policy "reminders: read own" on public.reminders for select to authenticated
  using (to_user = auth.uid() or from_user = auth.uid());

-- Only about a trip, home or bill you're on, and only to someone who's on it too (joined, or linked
-- to one of its names) — so an account id alone isn't enough to message anyone.
create policy "reminders: send to someone you split with" on public.reminders for insert to authenticated
  with check (
    from_user = auth.uid() and (
      (kind = 'trip' and public.is_trip_member(item_id, auth.uid()) and (
        public.is_trip_member(item_id, to_user)
        or exists (select 1 from public.trips t, jsonb_each_text(t.person_links) l where t.id = item_id and l.value = to_user::text)
      ))
      or (kind = 'home' and public.is_home_member(item_id, auth.uid()) and (
        public.is_home_member(item_id, to_user)
        or exists (select 1 from public.homes h, jsonb_each_text(h.person_links) l where h.id = item_id and l.value = to_user::text)
      ))
      or (kind = 'bill' and public.is_bill_member(item_id, auth.uid()) and (
        public.is_bill_member(item_id, to_user)
        or exists (select 1 from public.split_records b where b.id = item_id
          and b.full_people @> jsonb_build_array(jsonb_build_object('userId', to_user::text)))
        or exists (select 1 from public.friends f where f.user_id = auth.uid() and f.linked_user_id = to_user)
      ))
    )
  );
