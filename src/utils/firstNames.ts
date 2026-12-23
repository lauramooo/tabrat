/**
 * Names are stored whole ("Ana Rivera") because they're how a rat is matched across bills, payments and groups,
 * but the app shows only the first word. `Text` runs everything it draws through `firstNames`, which swaps any
 * known full name in a string for its first word. The known names are set from the store (see `_layout`).
 */

/** The first word of a name. */
export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? '';

let pattern: RegExp | null = null;
/** Each known full name (lower case, single spaces) and how it's shown. */
let shown = new Map<string, string>();

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const clean = (n: string) => n.trim().replace(/\s+/g, ' ');

/**
 * `groups` is each group's, bill's or home's names. Every name with a space in it is known (one-word names are
 * already their first name). Two different people in the same group who share a first name get the start of their
 * last name after it — "Ana L." and "Ana R.", or "Ana Lo." and "Ana Le." if the initials match too.
 */
export function setFullNames(groups: Iterable<Iterable<string | undefined | null>>) {
  const next = new Map<string, string>();
  for (const group of groups) {
    const names = [...new Set([...group].map((n) => (n ? clean(n) : '')).filter(Boolean).map((n) => n.toLowerCase()))];
    const original = new Map<string, string>();
    for (const n of group) if (n && clean(n)) original.set(clean(n).toLowerCase(), clean(n));
    for (const n of names) {
      if (!n.includes(' ')) continue;
      if (!next.has(n)) next.set(n, firstName(original.get(n)!));
    }
    // Same first name, different person, in this group.
    const byFirst = new Map<string, string[]>();
    for (const n of names) {
      const f = n.split(' ')[0];
      byFirst.set(f, [...(byFirst.get(f) ?? []), n]);
    }
    for (const same of byFirst.values()) {
      if (same.length < 2) continue;
      for (const n of same) {
        if (!n.includes(' ')) continue; // a lone first name stays as it is
        const last = n.split(' ').slice(1).join(' ');
        // As few letters of the last name as tell this one from the others with the same first name.
        let len = 1;
        while (len < last.length && same.some((o) => o !== n && o.includes(' ') && o.split(' ').slice(1).join(' ').startsWith(last.slice(0, len)))) len++;
        const initial = last.slice(0, len);
        // Shown the same everywhere: the most letters any group needed to tell it apart.
        const label = `${firstName(original.get(n)!)} ${initial[0].toUpperCase()}${initial.slice(1)}.`;
        if (label.length > (next.get(n)?.length ?? 0)) next.set(n, label);
      }
    }
  }
  shown = next;
  const keys = [...next.keys()].sort((a, b) => b.length - a.length);
  // Longest first, so "Ana Maria Lopez" is found before "Ana Maria".
  pattern = keys.length ? new RegExp(`(?<![\\p{L}\\p{N}])(?:${keys.map(escape).join('|')})(?![\\p{L}\\p{N}])`, 'giu') : null;
}

/** `text` with each known full name shortened to how it's shown. */
export function firstNames(text: string): string {
  return pattern ? text.replace(pattern, (m) => shown.get(clean(m).toLowerCase()) ?? firstName(m)) : text;
}
