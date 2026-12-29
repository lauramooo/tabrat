-- Burrow dash is gone (it never shipped), and with it the daily board; three games join Rat math and Cheese run:
-- Sewer surfer, Rat pack and Trap dodge. Every game now keeps your best, and every board is all-time.
delete from public.game_scores where game not in ('math', 'run');
alter table public.game_scores drop constraint game_scores_game_check;
alter table public.game_scores add constraint game_scores_game_check
  check (game in ('math', 'run', 'sewer', 'pack', 'traps'));

drop function public.submit_game_score(text, integer, date);
drop function public.game_leaderboard(text, integer, date);
alter table public.game_scores drop column day;

create function public.submit_game_score(p_game text, p_score integer)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare best integer;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if p_game not in ('math', 'run', 'sewer', 'pack', 'traps') then raise exception 'unknown game'; end if;
  -- Past what a person could reach: Rat math has 100 levels; Rat pack's floor holds a few hundred rats; the
  -- others go on as long as you last.
  if p_score < 0 or (p_game = 'math' and p_score > 100) or (p_game = 'pack' and p_score > 500)
    or (p_game in ('run', 'sewer', 'traps') and p_score > 1000000) then
    raise exception 'score out of range';
  end if;
  insert into public.game_scores as g (user_id, game, score) values (auth.uid(), p_game, p_score)
  on conflict (user_id, game) do update set score = excluded.score, updated_at = now()
    where excluded.score > g.score;
  select score into best from public.game_scores where user_id = auth.uid() and game = p_game;
  return best;
end;
$$;

revoke execute on function public.submit_game_score(text, integer) from public, anon;
grant execute on function public.submit_game_score(text, integer) to authenticated;

create function public.game_leaderboard(p_game text, p_limit integer default 50)
returns table(rank bigint, name text, photo_url text, score integer, is_me boolean)
language sql
stable
security definer
set search_path = public
as $$
  with ranked as (
    select g.user_id, g.score, p.photo_url,
      row_number() over (order by g.score desc, g.updated_at asc) as rank,
      nullif(trim(p.display_name), '') as full_name
    from public.game_scores g
    left join public.profiles p on p.id = g.user_id
    where auth.uid() is not null and g.game = p_game and g.score > 0
  )
  select r.rank, coalesce(split_part(r.full_name, ' ', 1), 'A rat') as name, r.photo_url, r.score,
    r.user_id = auth.uid() as is_me
  from ranked r
  where r.rank <= least(greatest(p_limit, 1), 100) or r.user_id = auth.uid()
  order by r.rank;
$$;

revoke execute on function public.game_leaderboard(text, integer) from public, anon;
grant execute on function public.game_leaderboard(text, integer) to authenticated;
