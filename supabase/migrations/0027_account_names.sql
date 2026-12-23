-- account_names: the current display name of each linked account, so a rat linked to an account goes by
-- the name that account set for itself — on every device, not just on the one that linked them. Same shape
-- and same access as account_photos (0012): takes the account ids from person_links / friends.linked_user_id.
create function public.account_names(ids uuid[])
returns table(id uuid, display_name text)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.display_name from public.profiles p
  where auth.uid() is not null and p.id = any(ids) and nullif(trim(p.display_name), '') is not null;
$$;

revoke execute on function public.account_names(uuid[]) from public, anon;
grant execute on function public.account_names(uuid[]) to authenticated;
