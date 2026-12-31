import type { Rand } from './seeded';

/**
 * Rat conga: a line of rats on a grid, led by the first. It moves one cell a step the way it's heading; a cheese
 * picked up adds a rat at the back; running into the edge or into the line itself ends it. No drawing here (the
 * screen is `app/games/pack.tsx`).
 */
export type Way = 'up' | 'right' | 'down' | 'left';
export type Pack = { cols: number; rows: number; rats: number[]; heading: Way; cheese: number };

const MOVE: Record<Way, { x: number; y: number }> = { up: { x: 0, y: -1 }, right: { x: 1, y: 0 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 } };
const BACK: Record<Way, Way> = { up: 'down', right: 'left', down: 'up', left: 'right' };

/** The rats the pack starts with. */
export const START_RATS = 3;
/** How many turns can wait to be taken: a quick swipe-swipe is two turns, at the next two steps. */
export const TURNS_AHEAD = 2;

/** A cheese on an empty cell (none left: -1). */
export function placeCheese(cols: number, rows: number, rats: number[], rand: Rand): number {
  const taken = new Set(rats);
  const free: number[] = [];
  for (let i = 0; i < cols * rows; i++) if (!taken.has(i)) free.push(i);
  return free.length ? free[Math.floor(rand() * free.length)] : -1;
}

/** A new pack: three rats in the middle row, heading right, and a cheese. */
export function newPack(cols: number, rows: number, rand: Rand): Pack {
  const y = Math.floor(rows / 2), x = Math.floor(cols / 3);
  const rats = Array.from({ length: START_RATS }, (_, i) => y * cols + x - i);
  return { cols, rows, rats, heading: 'right', cheese: placeCheese(cols, rows, rats, rand) };
}

/**
 * A swipe, onto the turns waiting: dropped if it's the way the pack (after the turns before it) already goes or
 * straight back on itself, and once `TURNS_AHEAD` are waiting.
 */
export function queueTurn(turns: Way[], heading: Way, way: Way): Way[] {
  const last = turns.length ? turns[turns.length - 1] : heading;
  if (way === last || way === BACK[last] || turns.length >= TURNS_AHEAD) return turns;
  return [...turns, way];
}

/** One step the way `heading` says: the pack after it, and whether it ate or crashed. */
export function advance(pack: Pack, heading: Way, rand: Rand): { pack: Pack; ate: boolean; crashed: boolean } {
  const { cols, rows, rats } = pack;
  const head = rats[0], m = MOVE[heading];
  const x = (head % cols) + m.x, y = Math.floor(head / cols) + m.y;
  if (x < 0 || y < 0 || x >= cols || y >= rows) return { pack: { ...pack, heading }, ate: false, crashed: true };
  const next = y * cols + x;
  const ate = next === pack.cheese;
  // The last rat moves off its cell this step (unless the pack grows), so the head may take it.
  const body = ate ? rats : rats.slice(0, -1);
  if (body.includes(next)) return { pack: { ...pack, heading }, ate: false, crashed: true };
  const moved = [next, ...body];
  return { pack: { ...pack, rats: moved, heading, cheese: ate ? placeCheese(cols, rows, moved, rand) : pack.cheese }, ate, crashed: false };
}

/** How long a step takes: quicker as the pack grows, to a floor. */
export const stepMs = (rats: number) => Math.max(95, 200 - (rats - START_RATS) * 5);
