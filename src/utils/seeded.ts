export type Rand = () => number;

/** A repeatable sequence from a seed (mulberry32): the daily maze is the same for everyone. */
export function seeded(seed: number): Rand {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Today on this phone, "2026-12-27": the daily game's name and its seed. */
export function today(now = new Date()) {
  const p = (n: number) => String(n).padStart(2, '0');
  const day = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
  return { day, seed: Number(day.replace(/-/g, '')) };
}
