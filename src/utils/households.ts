import type { Settlement } from '@/utils/calculator';
import { sameName } from '@/utils/sortPeople';

/**
 * Households: rats in a group whose money is shared (a couple, parents and kids). Everyone keeps their own share of
 * every expense; only who owes who treats them as one — what one is owed covers what another owes, nobody in it owes
 * anyone else in it, and paying any of them pays them all. `Trip.households` / `Home.households` is a list of them,
 * each a list of names.
 *
 * In a settlement a household goes by one of its rats (`from` / `to`): you, when you're in it, so everything that
 * asks "is this mine?" and every payment recorded still names a real rat; otherwise its first. `fromAll` / `toAll` has everyone in it.
 */
export type Households = string[][];

/** The household `name` is in, or undefined. */
export const householdOf = (households: Households | undefined, name: string) =>
  households?.find((h) => h.length > 1 && h.some((n) => sameName(n, name)));

/** The rat a household goes by in a settlement: `me` when they're in it, else its first. Anyone else is themselves. */
export function payerFor(households: Households | undefined, me: string | null | undefined, name: string) {
  const home = householdOf(households, name);
  if (!home) return name;
  return (me && home.find((n) => sameName(n, me))) || home[0];
}

/** Everyone `name` settles up with as one, the rat it goes by first; just them when they're in no household. */
export function membersOf(households: Households | undefined, me: string | null | undefined, name: string) {
  const home = householdOf(households, name);
  if (!home) return [name];
  const lead = payerFor(households, me, name);
  return [lead, ...home.filter((n) => n !== lead)];
}

/** Payments (or debts) as between households, each by the rat it goes by. */
export const betweenHouseholds = <P extends { from: string; to: string }>(list: P[], households: Households | undefined, me?: string | null): P[] =>
  (households?.length ? list.map((p) => ({ ...p, from: payerFor(households, me, p.from), to: payerFor(households, me, p.to) })) : list);

/** "Mia & Tom", "Mia, Tom & Bo". `nick` is how you see them. */
export function togetherName(names: string[], nick: (n: string) => string = (n) => n) {
  const shown = names.map(nick);
  return shown.length < 2 ? shown.join('') : `${shown.slice(0, -1).join(', ')} & ${shown[shown.length - 1]}`;
}

export const fromNames = (d: Settlement) => d.fromAll ?? [d.from];
export const toNames = (d: Settlement) => d.toAll ?? [d.to];

/** "Ana owes Mia & Tom", "Mia & Tom owe Ana" — and, given `me`, "You owe Ana", "You & Tom owe Ana", "Ana owes you & Tom". */
export function owesText(d: Settlement, { me, nick = (n) => n }: { me?: string | null; nick?: (n: string) => string } = {}) {
  const said = (you: string) => (n: string) => (me && sameName(n, me) ? you : nick(n));
  const from = fromNames(d);
  const plural = from.length > 1 || (!!me && sameName(d.from, me));
  return `${togetherName(from, said('You'))} ${plural ? 'owe' : 'owes'} ${togetherName(toNames(d), said('you'))}`;
}

/** Households once the group's rats have changed: whoever left is out, and one rat alone isn't a household. Undefined when there are none. */
export function keepHouseholds(households: Households | undefined, people: string[]): Households | undefined {
  const kept = (households ?? []).map((h) => h.filter((n) => people.some((p) => sameName(p, n)))).filter((h) => h.length > 1);
  return kept.length ? kept : undefined;
}

/** `from` goes by `to` now (linked to their account). */
export const renameInHouseholds = (households: Households | undefined, from: string, to: string) =>
  households?.map((h) => h.map((n) => (sameName(n, from) ? to : n)));
