-- Households: rats in a group whose money is shared, so they settle up as one. A list of lists of names,
-- [["Mia", "Tom"]]; null = none. Shares and expenses are untouched: only who owes who reads it.

alter table public.trips add column if not exists households jsonb;
alter table public.homes add column if not exists households jsonb;

-- The view-only link settles them as one too.
create or replace function public.view_shared(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  t public.trips;
  h public.homes;
  b public.split_records;
begin
  if p_token is null or length(p_token) < 16 then return null; end if;
  select * into t from public.trips where share_token = p_token;
  if found then
    return jsonb_build_object(
      'kind', 'trip', 'group_kind', coalesce(t.kind, 'trip'), 'name', t.name, 'currency', coalesce(t.currency, 'USD'), 'simplify', t.simplify,
      'people', to_jsonb(coalesce(t.people, '{}')), 'households', t.households, 'start_date', t.start_date, 'end_date', t.end_date,
      'expenses', coalesce((select jsonb_agg(public.shared_expense(r) order by r.date) from public.split_records r where r.trip_id = t.id), '[]'::jsonb),
      'payments', coalesce((select jsonb_agg(jsonb_build_object('from', p.from_name, 'to', p.to_name, 'amount', p.amount, 'date', p.date, 'method', p.method, 'pending', p.via_link and not p.confirmed) order by p.date)
        from public.trip_payments p where p.trip_id = t.id and p.id not like 'bill:%'), '[]'::jsonb)
    );
  end if;
  select * into h from public.homes where share_token = p_token;
  if found then
    return jsonb_build_object(
      'kind', 'home', 'group_kind', coalesce(h.kind, 'home'),
      'name', h.name, 'currency', coalesce(h.currency, 'USD'), 'simplify', h.simplify,
      'people', to_jsonb(coalesce(h.members, '{}')), 'households', h.households,
      'expenses', coalesce((select jsonb_agg(public.shared_expense(r) order by r.date) from public.split_records r where r.home_id = h.id), '[]'::jsonb),
      'payments', coalesce((select jsonb_agg(jsonb_build_object('from', p.from_name, 'to', p.to_name, 'amount', p.amount, 'date', p.date, 'method', p.method, 'pending', p.via_link and not p.confirmed) order by p.date)
        from public.home_payments p where p.home_id = h.id and p.id not like 'bill:%'), '[]'::jsonb)
    );
  end if;
  select * into b from public.split_records where share_token = p_token;
  if found then
    return jsonb_build_object('kind', 'bill', 'name', b.restaurant_name, 'currency', coalesce(b.currency, 'USD'),
      'people', to_jsonb(b.people), 'expenses', jsonb_build_array(public.shared_expense(b)), 'payments', '[]'::jsonb);
  end if;
  return null;
end;
$$;
revoke execute on function public.view_shared(text) from public;
grant execute on function public.view_shared(text) to anon, authenticated;
