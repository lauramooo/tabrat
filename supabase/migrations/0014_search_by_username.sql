-- Adding a rat can find them by username, not just by the name they chose: typing "@sam_lee" (or
-- "sam_lee") matches usernames as well as names. Same privacy rules as 0012: people you're already
-- connected to match from 2 letters, everyone else from 3 — except an exact username, which always
-- matches, so someone who shares their username can be found without knowing anything else.
create or replace function public.search_accounts(q text)
returns table(id uuid, display_name text, username text, photo_url text, connected boolean)
language sql
stable
security definer
set search_path = public
as $$
  with raw as (
    select lower(trim(q)) as r
  ),
  term as (
    -- A leading @ means "this is a username": search usernames only.
    select left(raw.r, 1) = '@' as handle_only,
      replace(replace(replace(ltrim(raw.r, '@'), '\', '\\'), '%', '\%'), '_', '\_') as t,
      ltrim(raw.r, '@') as exact
    from raw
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
    select p.id, p.display_name, p.username, p.photo_url,
      (p.id in (select uid from connected)) as connected,
      (lower(p.username) = term.exact) as exact_handle
    from public.profiles p, term
    where auth.uid() is not null
      and p.id <> auth.uid()
      and p.display_name is not null
      and length(term.t) >= 2
      and (
        -- start of the name or of any word in it: "sam" finds "Sam Lee" and "Lee Sam", not "Pisamo"
        (not term.handle_only and (lower(p.display_name) like term.t || '%' or lower(p.display_name) like '% ' || term.t || '%'))
        or lower(p.username) like term.t || '%'
      )
  )
  select id, display_name, username,
    -- older rows hold an on-device file path from before photos were uploaded — useless to anyone else
    case when photo_url like 'https://%' then photo_url end, connected
  from matches, term
  where connected or exact_handle or length(term.t) >= 3
  order by exact_handle desc, connected desc, lower(display_name)
  limit 6;
$$;
