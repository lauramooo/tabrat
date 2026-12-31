import { supabase } from '@/lib/supabase';
import { getStorageItem, setStorageItem } from '@/utils/profileStorage';

/**
 * The hidden games behind Home's cheese: Rat math (scored by the highest level passed), Sewer surfer,
 * Rat conga (the most rats in one line) and Trap dodge — each the best you've done. A score is kept on the phone
 * first and sent up after; `submit_game_score` (migration 0036) only ever raises a best, so sending it again — each
 * time the games page opens — is safe and catches up a score made offline.
 */
export type GameId = 'math' | 'sewer' | 'pack' | 'traps';
export const GAME_IDS: GameId[] = ['math', 'sewer', 'pack', 'traps'];

/** A player by first name and photo only (`game_leaderboard`) — never a username. */
export type LeaderRow = { rank: number; name: string; photoUrl: string | null; score: number; isMe: boolean };

// Per account, so someone else signing in on this phone doesn't send up your score as theirs.
async function scoreKey(game: GameId) {
  const { data } = await supabase.auth.getSession();
  return `game_best_${game}_${data.session?.user.id ?? 'guest'}`;
}

/** Your best at a game (0 before you've played it). */
export async function getBest(game: GameId): Promise<number> {
  const n = Number(await getStorageItem(await scoreKey(game)));
  return Number.isFinite(n) ? n : 0;
}

/** Keeps a score if it's your best, and sends it up. Returns the best. */
export async function recordScore(game: GameId, score: number): Promise<number> {
  const best = Math.max(await getBest(game), Math.floor(score));
  await setStorageItem(await scoreKey(game), String(best));
  void sendBest(game);
  return best;
}

/** Sends the phone's best to the leaderboard. Quiet on failure: the next open of the games page sends it again. */
export async function sendBest(game: GameId): Promise<void> {
  const score = await getBest(game);
  if (score <= 0) return;
  const { data, error } = await supabase.rpc('submit_game_score', { p_game: game, p_score: score });
  // The server's best is higher (played on another phone): take it here too.
  if (!error && typeof data === 'number' && data > score) await setStorageItem(await scoreKey(game), String(data));
}

/** A game's leaderboard. */
export async function fetchLeaderboard(game: GameId): Promise<LeaderRow[]> {
  const { data, error } = await supabase.rpc('game_leaderboard', { p_game: game, p_limit: 50 });
  if (error) throw error;
  return ((data ?? []) as { rank: number; name: string; photo_url: string | null; score: number; is_me: boolean }[])
    .map((r) => ({ rank: Number(r.rank), name: r.name, photoUrl: r.photo_url, score: r.score, isMe: r.is_me }));
}

/** The best score among your own rats (`top_rat_score`, migration 0044), or null when none of them has played. */
export type TopRat = { userId: string; name: string; photoUrl: string | null; score: number };
export async function fetchTopRat(game: GameId): Promise<TopRat | null> {
  const { data, error } = await supabase.rpc('top_rat_score', { p_game: game });
  if (error) throw error;
  const r = ((data ?? []) as { user_id: string; name: string; photo_url: string | null; score: number }[])[0];
  return r ? { userId: r.user_id, name: r.name, photoUrl: r.photo_url, score: r.score } : null;
}

/** A best as a game's card says it: Rat math's a level, Rat conga's rats, the others a number. */
export const bestLabel = (game: GameId, score: number) =>
  game === 'math' ? `Level ${score}` : game === 'pack' ? `${score} rats` : score.toLocaleString();
