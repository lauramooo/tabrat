-- account_usernames: the @username of each linked account, for a rat's page on the Rats tab. Same shape and
-- access as account_names (0027); usernames are already findable through search_accounts (0014).
create function public.account_usernames(ids uuid[])
returns table(id uuid, username text)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.username from public.profiles p
  where auth.uid() is not null and p.id = any(ids) and nullif(trim(p.username), '') is not null;
$$;

revoke execute on function public.account_usernames(uuid[]) from public, anon;
grant execute on function public.account_usernames(uuid[]) to authenticated;
