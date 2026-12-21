-- Look a code up without joining it: what it opens (a trip, a home or a bill), its name and who made it,
-- and whether you're already on it, so the app can ask "join this?" (or say you're already on it) before redeeming
-- it with join_by_code. Security definer for the same reason
-- join_by_code is: a non-member can't read the row, but knowing its code is the credential. Reads only; adds
-- nobody to anything.
create function public.preview_join_code(code text)
returns table(kind text, name text, owner_name text, already_member boolean)
language plpgsql
stable
security definer set search_path = public
as $$
declare
  v_code text := upper(trim(code));
begin
  return query
    select 'trip'::text, t.name, p.display_name,
           t.user_id = auth.uid() or exists (select 1 from public.trip_members m where m.trip_id = t.id and m.user_id = auth.uid())
    from public.trips t left join public.profiles p on p.id = t.user_id
    where t.join_code = v_code;
  if found then return; end if;

  return query
    select 'home'::text, h.name, p.display_name,
           h.user_id = auth.uid() or exists (select 1 from public.home_members m where m.home_id = h.id and m.user_id = auth.uid())
    from public.homes h left join public.profiles p on p.id = h.user_id
    where h.join_code = v_code;
  if found then return; end if;

  return query
    select 'bill'::text, r.restaurant_name, p.display_name,
           r.user_id = auth.uid() or exists (select 1 from public.bill_members m where m.bill_id = r.id and m.user_id = auth.uid())
    from public.split_records r left join public.profiles p on p.id = r.user_id
    where r.join_code = v_code;
  if found then return; end if;

  raise exception 'Invalid code';
end;
$$;

revoke all on function public.preview_join_code(text) from public;
grant execute on function public.preview_join_code(text) to authenticated;
