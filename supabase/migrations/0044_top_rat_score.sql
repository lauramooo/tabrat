-- The best score at a game among your own rats (the linked accounts on your rat list), for the marker on Rat math's
-- track. As much as the leaderboard says about them (first name, photo, score), plus the account id you already hold.
create or replace function public.top_rat_score(p_game text)
returns table(user_id uuid, name text, photo_url text, score integer)
language sql
stable
security definer
set search_path = public
as $$
  select g.user_id, coalesce(split_part(nullif(trim(p.display_name), ''), ' ', 1), 'A rat') as name, p.photo_url, g.score
  from public.game_scores g
  left join public.profiles p on p.id = g.user_id
  where g.game = p_game and g.score > 0 and g.user_id <> auth.uid()
    and exists (select 1 from public.friends f where f.user_id = auth.uid() and f.linked_user_id = g.user_id)
  order by g.score desc, g.updated_at asc
  limit 1;
$$;

revoke execute on function public.top_rat_score(text) from public, anon;
grant execute on function public.top_rat_score(text) to authenticated;
