export type SwipeWay = 'up' | 'right' | 'down' | 'left';

/** The way a drag went, by its longer side, or null while it's shorter than `min` points. */
export function swipeWay(dx: number, dy: number, min = 14): SwipeWay | null {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < min) return null;
  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
}
