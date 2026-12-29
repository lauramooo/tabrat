import type { Rand } from './seeded';

/**
 * Trap dodge: a 3×3 kitchen floor. Each wave sets traps on some of the tiles — they wobble first, as a warning —
 * then they snap, and the rat had better be on a tile without one. Tap a tile to hop there. Waves come with more
 * traps and less warning; sometimes a cheese sits on a safe tile, worth a hop. No drawing here (the screen is
 * `app/games/traps.tsx`).
 */
export const SIDE = 3;
export const TILES = SIDE * SIDE;
/** At most this many of the nine are trapped, so there's always room to hop to. */
export const MOST_TRAPS = 6;
export const CHEESE_POINTS = 3;
/** Between one snap and the next wave's warning. */
export const REST_MS = 260;

export type Wave = { traps: number[]; warnMs: number; cheese: number | null };

/** The `n`th wave (from 1): how many traps, how long they wobble first, and where a cheese is, if there's one. */
export function makeWave(n: number, rat: number, rand: Rand): Wave {
  const count = Math.min(MOST_TRAPS, 1 + Math.floor((n + 1) / 3));
  const warnMs = Math.max(420, Math.round(1100 - n * 22));
  const tiles = Array.from({ length: TILES }, (_, i) => i);
  // Shuffled, then the first `count` are traps; the rat's own tile is a trap more often than not, so it has to move.
  for (let k = tiles.length - 1; k > 0; k--) { const j = Math.floor(rand() * (k + 1)); [tiles[k], tiles[j]] = [tiles[j], tiles[k]]; }
  let traps = tiles.slice(0, count);
  if (!traps.includes(rat) && rand() < 0.6) traps = [rat, ...traps.slice(0, -1)];
  const safe = tiles.filter((t) => !traps.includes(t) && t !== rat);
  const cheese = n > 2 && safe.length && rand() < 0.35 ? safe[Math.floor(rand() * safe.length)] : null;
  return { traps, warnMs, cheese };
}
