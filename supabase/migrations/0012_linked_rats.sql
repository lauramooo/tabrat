-- Rats linked to real accounts. A rat is still just a name everywhere (trip people, home members,
-- payments, bills) — these columns only record which account a name belongs to, when known.
--   friends.linked_user_id  — your own rat list: "my rat Sam is this account"
--   trips/homes.person_links — shared with everyone on the trip/home: { "<name>": "<user id>" }
-- Unlinked names are guests.

alter table public.friends add column if not exists linked_user_id uuid references auth.users(id) on delete set null;
alter table public.trips add column if not exists person_links jsonb not null default '{}'::jsonb;
alter table public.homes add column if not exists person_links jsonb not null default '{}'::jsonb;

-- Find accounts by the name people chose for themselves, so adding a rat can link to the real
-- person. RLS only lets you read your own profile, so this runs with elevated privileges and returns
-- just enough to pick the right person (name, username to tell two Sams apart, photo) — never email.
-- People you already share a trip/home/bill with (or have linked before) come first and match from
-- 2 letters; everyone else only from 3, and the list is capped, so it can't be paged through.
create function public.search_accounts(q text)
returns table(id uuid, display_name text, username text, photo_url text, connected boolean)
language sql
stable
security definer
set search_path = public
as $$
  with term as (
    select replace(replace(replace(lower(trim(q)), '\', '\\'), '%', '\%'), '_', '\_') as t
  ),
  my_trips as (
    select id from public.trips where user_id = auth.uid()
    union select trip_id from public.trip_members where user_id = auth.uid()
  ),
  my_homes as (
    select id from public.homes where user_id = auth.uid()
    union select home_id from public.home_members where user_id = auth.uid()
  ),
  my_bills as (
    select id from public.split_records where user_id = auth.uid() and trip_id is null and home_id is null
    union select bill_id from public.bill_members where user_id = auth.uid()
  ),
  connected as (
    select user_id as uid from public.trips where id in (select id from my_trips)
    union select user_id from public.trip_members where trip_id in (select id from my_trips)
    union select user_id from public.homes where id in (select id from my_homes)
    union select user_id from public.home_members where home_id in (select id from my_homes)
    union select user_id from public.split_records where id in (select id from my_bills)
    union select user_id from public.bill_members where bill_id in (select id from my_bills)
    union select linked_user_id from public.friends where user_id = auth.uid() and linked_user_id is not null
  ),
  matches as (
    select p.id, p.display_name, p.username, p.photo_url, (p.id in (select uid from connected)) as connected
    from public.profiles p, term
    where auth.uid() is not null
      and p.id <> auth.uid()
      and p.display_name is not null
      and length(term.t) >= 2
      -- start of the name or of any word in it: "sam" finds "Sam Lee" and "Lee Sam", not "Pisamo"
      and (lower(p.display_name) like term.t || '%' or lower(p.display_name) like '% ' || term.t || '%')
  )
  select id, display_name, username,
    -- older rows hold an on-device file path from before photos were uploaded — useless to anyone else
    case when photo_url like 'https://%' then photo_url end, connected
  from matches, term
  where connected or length(term.t) >= 3
  order by connected desc, lower(display_name)
  limit 6;
$$;

revoke execute on function public.search_accounts(text) from public, anon;
grant execute on function public.search_accounts(text) to authenticated;

-- Photos of linked rats, so a trip/home/bill shows each real person's own picture instead of their
-- initials. Takes the account ids from person_links / friends.linked_user_id; returns only uploaded
-- (https) photos.
create function public.account_photos(ids uuid[])
returns table(id uuid, photo_url text)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.photo_url from public.profiles p
  where auth.uid() is not null and p.id = any(ids) and p.photo_url like 'https://%';
$$;

revoke execute on function public.account_photos(uuid[]) from public, anon;
grant execute on function public.account_photos(uuid[]) to authenticated;

-- Profile photos: public to read (everyone you split with sees them), each account writes only
-- inside its own <user id>/ folder.
insert into storage.buckets (id, name, public) values ('avatars', 'avatars', true)
on conflict (id) do update set public = true;

create policy "avatars: upload own" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatars: update own" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatars: delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatars: list own" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
