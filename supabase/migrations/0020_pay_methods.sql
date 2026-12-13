-- How each account likes to be paid (their handle on each pay app, and the preferred one), so the
-- person who owes on a bill sees where to send it. Written by the account itself with the rest of
-- its profile; read by others only through account_pay_methods, one preferred method per account.
alter table public.profiles add column if not exists pay_handles jsonb not null default '{}'::jsonb;
alter table public.profiles add column if not exists default_pay_app text;

create function public.account_pay_methods(ids uuid[])
returns table(id uuid, pay_handles jsonb, default_pay_app text)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.pay_handles, p.default_pay_app from public.profiles p
  where auth.uid() is not null and p.id = any(ids) and p.default_pay_app is not null;
$$;

revoke execute on function public.account_pay_methods(uuid[]) from public, anon;
grant execute on function public.account_pay_methods(uuid[]) to authenticated;
