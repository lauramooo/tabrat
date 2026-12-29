-- Burrow dash takes Split the cheese's place (split never shipped), as the daily game: today's maze is the same
-- for everyone, its board is that day's, and the first try of a day is the one that counts — the rules 0034 made
-- for split, under the new name.
delete from public.game_scores where game = 'split';
alter table public.game_scores drop constraint game_scores_game_check;
alter table public.game_scores add constraint game_scores_game_check check (game in ('math', 'run', 'burrow'));

drop function public.submit_game_score(text, integer, date);
create function public.submit_game_score(p_game text, p_score integer, p_day date default null)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare best integer;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if p_game not in ('math', 'run', 'burrow') then raise exception 'unknown game'; end if;
  -- Past what a person could reach: Rat math has 100 levels; a run of hours; today's maze's crumbs and seconds.
  if p_score < 0 or (p_game = 'math' and p_score > 100) or (p_game = 'run' and p_score > 1000000)
    or (p_game = 'burrow' and p_score > 5000) then
    raise exception 'score out of range';
  end if;
  if p_game = 'burrow' then
    -- The phone's own date: within a day of the server's, whatever its time zone.
    if p_day is null or p_day not between current_date - 1 and current_date + 1 then raise exception 'bad day'; end if;
    insert into public.game_scores as g (user_id, game, score, day) values (auth.uid(), p_game, p_score, p_day)
    on conflict (user_id, game) do update set score = excluded.score, day = excluded.day, updated_at = now()
      where g.day is distinct from excluded.day;
    select score into best from public.game_scores where user_id = auth.uid() and game = p_game and day = p_day;
    return best;
  end if;
  insert into public.game_scores as g (user_id, game, score) values (auth.uid(), p_game, p_score)
  on conflict (user_id, game) do update set score = excluded.score, updated_at = now()
    where excluded.score > g.score;
  select score into best from public.game_scores where user_id = auth.uid() and game = p_game;
  return best;
end;
$$;

revoke execute on function public.submit_game_score(text, integer, date) from public, anon;
grant execute on function public.submit_game_score(text, integer, date) to authenticated;

drop function public.game_leaderboard(text, integer, date);
create function public.game_leaderboard(p_game text, p_limit integer default 50, p_day date default null)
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
      and (p_game <> 'burrow' or g.day = p_day)
  )
  select r.rank, coalesce(split_part(r.full_name, ' ', 1), 'A rat') as name, r.photo_url, r.score,
    r.user_id = auth.uid() as is_me
  from ranked r
  where r.rank <= least(greatest(p_limit, 1), 100) or r.user_id = auth.uid()
  order by r.rank;
$$;

revoke execute on function public.game_leaderboard(text, integer, date) from public, anon;
grant execute on function public.game_leaderboard(text, integer, date) to authenticated;
