-- game_scores: each account's best in the hidden games behind Home's cheese — Rat math (the highest level
-- passed) and Cheese run (the most points in one run). One row per account per game, only ever raised.
--
-- Nobody reads or writes the table directly: submit_game_score keeps the best, game_leaderboard ranks
-- everyone. The leaderboard shows other players by first name and last initial only — never a username,
-- photo or full name — so playing doesn't make anyone findable.
create table public.game_scores (
  user_id uuid not null references auth.users(id) on delete cascade,
  game text not null check (game in ('math', 'run')),
  score integer not null check (score >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, game)
);

alter table public.game_scores enable row level security;
-- Your own rows only; everyone else's come through game_leaderboard, without their ids.
create policy "read own game scores" on public.game_scores for select using (auth.uid() = user_id);

create index game_scores_rank on public.game_scores (game, score desc, updated_at);

-- Keeps the higher of the stored score and this one. `updated_at` moves only when the score goes up, so a tie
-- on the leaderboard goes to whoever got there first.
create function public.submit_game_score(p_game text, p_score integer)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare best integer;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if p_game not in ('math', 'run') then raise exception 'unknown game'; end if;
  -- Past what a person could reach: a level well beyond the last written one, or a run of hours.
  if p_score < 0 or (p_game = 'math' and p_score > 500) or (p_game = 'run' and p_score > 1000000) then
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

-- The top `p_limit` for a game, plus the caller's own row when they're further down. `name` is the first word
-- of the account's name and the initial of its last ("Laura M."); accounts with no name set yet are "A rat".
create function public.game_leaderboard(p_game text, p_limit integer default 50)
returns table(rank bigint, name text, score integer, is_me boolean)
language sql
stable
security definer
set search_path = public
as $$
  with ranked as (
    select g.user_id, g.score,
      row_number() over (order by g.score desc, g.updated_at asc) as rank,
      nullif(trim(p.display_name), '') as full_name
    from public.game_scores g
    left join public.profiles p on p.id = g.user_id
    where auth.uid() is not null and g.game = p_game and g.score > 0
  )
  select r.rank,
    case when r.full_name is null then 'A rat'
      else split_part(r.full_name, ' ', 1)
        || coalesce(' ' || upper(left(nullif(regexp_replace(r.full_name, '^\S+\s*', ''), ''), 1)) || '.', '')
    end as name,
    r.score,
    r.user_id = auth.uid() as is_me
  from ranked r
  where r.rank <= least(greatest(p_limit, 1), 100) or r.user_id = auth.uid()
  order by r.rank;
$$;

revoke execute on function public.game_leaderboard(text, integer) from public, anon;
grant execute on function public.game_leaderboard(text, integer) to authenticated;
