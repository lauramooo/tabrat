-- Kinds of group, picked on Create a group. A dated kind (trip, event, other) is a trip row and an ongoing one
-- (home, couple, other) a home row, so the two money models stay as they are.
--   kind            what it is: trips 'trip' | 'event' | 'other', homes 'home' | 'couple' | 'other'; null = the table's own
--   resets          a home's balance: 'monthly' (settles month by month, as homes always have) or 'never' (one running
--                   balance); null = monthly
--   budget,
--   group_budget    a home's budgets, per month (a trip's are for the whole trip, already there)
--   default_split   how a new expense is split: { "<name>": weight, … }; null = equally

alter table public.trips add column if not exists kind text;
alter table public.trips add column if not exists default_split jsonb;
alter table public.trips drop constraint if exists trips_kind_check;
alter table public.trips add constraint trips_kind_check check (kind is null or kind in ('trip', 'event', 'other'));

alter table public.homes add column if not exists kind text;
alter table public.homes add column if not exists resets text;
alter table public.homes add column if not exists budget numeric;
alter table public.homes add column if not exists group_budget numeric;
alter table public.homes add column if not exists default_split jsonb;
alter table public.homes drop constraint if exists homes_kind_check;
alter table public.homes add constraint homes_kind_check check (kind is null or kind in ('home', 'couple', 'other'));
alter table public.homes drop constraint if exists homes_resets_check;
alter table public.homes add constraint homes_resets_check check (resets is null or resets in ('monthly', 'never'));
alter table public.homes drop constraint if exists homes_budgets_non_negative;
alter table public.homes add constraint homes_budgets_non_negative check ((budget is null or budget >= 0) and (group_budget is null or group_budget >= 0));

-- The view-only link says what kind of group it is, and a home that never resets shows one running balance there too.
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
      'people', to_jsonb(coalesce(t.people, '{}')), 'start_date', t.start_date, 'end_date', t.end_date,
      'expenses', coalesce((select jsonb_agg(public.shared_expense(r) order by r.date) from public.split_records r where r.trip_id = t.id), '[]'::jsonb),
      'payments', coalesce((select jsonb_agg(jsonb_build_object('from', p.from_name, 'to', p.to_name, 'amount', p.amount, 'date', p.date, 'method', p.method, 'pending', p.via_link and not p.confirmed) order by p.date)
        from public.trip_payments p where p.trip_id = t.id and p.id not like 'bill:%'), '[]'::jsonb)
    );
  end if;
  select * into h from public.homes where share_token = p_token;
  if found then
    return jsonb_build_object(
      'kind', 'home', 'group_kind', coalesce(h.kind, 'home'), 'resets', coalesce(h.resets, 'monthly'),
      'name', h.name, 'currency', coalesce(h.currency, 'USD'), 'simplify', h.simplify,
      'people', to_jsonb(coalesce(h.members, '{}')),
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
