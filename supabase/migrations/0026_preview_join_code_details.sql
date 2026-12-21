-- preview_join_code, with enough about the tab to draw its card before you've joined it: who's on it, its dates and
-- its total (a home's is this month's), as the Tabs page's cards show them. Still reads only. The return type
-- changes, so it's dropped and made again.
drop function if exists public.preview_join_code(text);

create function public.preview_join_code(code text)
returns table(
  kind text, name text, owner_name text, already_member boolean,
  people text[], total numeric, currency text, start_date text, end_date text, photo_url text,
  bill_date text, receipt_date text
)
language plpgsql
stable
security definer set search_path = public
as $$
declare
  v_code text := upper(trim(code));
begin
  return query
    select 'trip'::text, t.name, p.display_name,
           t.user_id = auth.uid() or exists (select 1 from public.trip_members m where m.trip_id = t.id and m.user_id = auth.uid()),
           coalesce(t.people, '{}'::text[]),
           coalesce((select sum(r.total) from public.split_records r where r.trip_id = t.id), 0),
           t.currency, t.start_date, t.end_date, t.photo_url, null::text, null::text
    from public.trips t left join public.profiles p on p.id = t.user_id
    where t.join_code = v_code;
  if found then return; end if;

  return query
    select 'home'::text, h.name, p.display_name,
           h.user_id = auth.uid() or exists (select 1 from public.home_members m where m.home_id = h.id and m.user_id = auth.uid()),
           coalesce(h.members, '{}'::text[]),
           coalesce((select sum(r.total) from public.split_records r
                     where r.home_id = h.id and left(r.date, 7) = to_char(now(), 'YYYY-MM')), 0),
           h.currency, null::text, h.end_date, null::text, null::text, null::text
    from public.homes h left join public.profiles p on p.id = h.user_id
    where h.join_code = v_code;
  if found then return; end if;

  return query
    select 'bill'::text, r.restaurant_name, p.display_name,
           r.user_id = auth.uid() or exists (select 1 from public.bill_members m where m.bill_id = r.id and m.user_id = auth.uid()),
           r.people, r.total, r.currency, null::text, null::text, null::text, r.date, r.receipt_date
    from public.split_records r left join public.profiles p on p.id = r.user_id
    where r.join_code = v_code;
  if found then return; end if;

  raise exception 'Invalid code';
end;
$$;

revoke all on function public.preview_join_code(text) from public;
grant execute on function public.preview_join_code(text) to authenticated;
