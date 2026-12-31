import { C } from '@/constants/colors';
import type { DefaultSplit, GroupKind, GroupRatId, Home, HomeKind, Trip, TripKind } from '@/types';
import { parseAmount } from '@/utils/calculator';

/**
 * The kinds of group, picked on Create a group. A kind is a preset: it fills in whether the group has dates or is
 * ongoing, and how a new expense is split, and every one of those can be changed. Ongoing decides the model
 * behind it: dates make a trip row (by day, closes when settled), ongoing a home row.
 *
 * Every place a group is drawn takes its colour and its name for itself from `groupLook`; its picture without a photo
 * is a rat in its colours, its kind's own until another is picked (`GroupArt`) — never a plane or a house.
 */

/** The kinds a new group can be. Other isn't one any more, but it's still a kind: groups already made as one keep it, and
 *  so does a trip or event that's ongoing, or a home or couple with dates (`group/new.tsx`). */
export const GROUP_KINDS: GroupKind[] = ['trip', 'event', 'couple', 'home'];

type Look = {
  /** The kind, in its chip and on the carousel: "Trip". */
  label: string;
  /** What the group is called in a sentence: "See full trip", "You created the event Sam's 30th". */
  noun: string;
  /** The cover's fill, and the ink on it (and the tile's) while there's no photo. */
  bg: string;
  fg: string;
};

const LOOK: Record<GroupKind, Look> = {
  trip: { label: 'Trip', noun: 'trip', bg: C.tripBg, fg: C.tripFg },
  home: { label: 'Home', noun: 'home', bg: C.homeBg, fg: C.homeFg },
  couple: { label: 'Couple', noun: 'group', bg: C.peachBg, fg: C.peachFg },
  event: { label: 'Event', noun: 'event', bg: C.purpleBg, fg: C.purpleFg },
  other: { label: 'Other', noun: 'group', bg: C.billBg, fg: C.billFg },
};

export const groupLook = (kind: GroupKind) => LOOK[kind];

/** "a" or "an" before a word: "an event". */
export const article = (word: string) => (/^[aeiou]/i.test(word) ? 'an' : 'a');

/** What each kind starts with: on dates or ongoing, and whether it's split by percent. */
export const KIND_PRESET: Record<GroupKind, { ongoing: boolean; shares: boolean; placeholder: string }> = {
  trip: { ongoing: false, shares: false, placeholder: 'Summer Europe trip' },
  home: { ongoing: true, shares: false, placeholder: 'Our apartment' },
  couple: { ongoing: true, shares: true, placeholder: 'Us two' },
  event: { ongoing: false, shares: false, placeholder: "Sam's 30th" },
  other: { ongoing: false, shares: false, placeholder: 'Name it' },
};

export const tripKind = (trip: Pick<Trip, 'kind'> | undefined): TripKind => trip?.kind ?? 'trip';
export const homeKind = (home: Pick<Home, 'kind'> | undefined): HomeKind => home?.kind ?? 'home';
/** A trip row's or a home row's kind, from which table it's in. */
export const kindOf = (type: 'trip' | 'home', group: Pick<Trip, 'kind'> | Pick<Home, 'kind'> | undefined): GroupKind =>
  type === 'trip' ? tripKind(group as Trip | undefined) : homeKind(group as Home | undefined);

/** The Other group's first rat, since taken out: only a group already on it still has it. */
const SHRUG_RAT: GroupRatId = 8;
/** Every rat picture, any of them for any kind of group (`groupRatChoices` puts them in order for one). */
export const GROUP_RAT_CHOICES: { id: GroupRatId; label: string }[] = [
  { id: 4, label: 'Martini rat' },
  { id: 12, label: 'Suitcase rat' },
  { id: 13, label: 'Road trip rat' },
  { id: 7, label: 'Party rat' },
  { id: 14, label: 'Concert rat' },
  { id: 15, label: 'Movie night rat' },
  { id: 1, label: 'Tails in a heart' },
  { id: 2, label: 'Hugging rats' },
  { id: 3, label: 'Lollipop rats' },
  { id: 9, label: 'Rat at the window' },
  { id: 10, label: 'Night in rat' },
  { id: 11, label: 'New keys rat' },
  { id: 16, label: 'Cheese rat' },
  { id: SHRUG_RAT, label: 'Shrugging rat' },
];
/** The rats drawn for each kind: a new group starts on one of its own at random (`randomRat`). */
const KIND_RATS: Record<GroupKind, GroupRatId[]> = { trip: [4, 12, 13], home: [9, 10, 11], couple: [1, 2, 3], event: [7, 14, 15], other: [16] };
/** Each kind's usual rat: what a group with none picked shows (a couple's goes by its id: `groupRat`). */
export const KIND_RAT: Record<GroupKind, GroupRatId> = { trip: 4, home: 9, couple: 1, event: 7, other: 16 };
/** The rat a new group of a kind starts with. */
export const randomRat = (kind: GroupKind): GroupRatId => KIND_RATS[kind][Math.floor(Math.random() * KIND_RATS[kind].length)];
/** Choose a rat's order for a group: the one it's on, then the rest of its kind's own, then all the others (the
 *  shrugging rat only for a group that's on it). */
export function groupRatChoices(kind: GroupKind, current: GroupRatId) {
  const rank = (id: GroupRatId) => (id === current ? 0 : KIND_RATS[kind].includes(id) ? 1 : 2);
  return GROUP_RAT_CHOICES.filter((c) => c.id !== SHRUG_RAT || c.id === current).sort((a, b) => rank(a.id) - rank(b.id));
}
/** The rat a group shows: the one picked, else its kind's own (a couple's by its id, the same on everyone's phone). */
export function groupRat(kind: GroupKind, group: { id: string; rat?: GroupRatId } | undefined): GroupRatId {
  if (group?.rat && GROUP_RAT_CHOICES.some((c) => c.id === group.rat)) return group.rat;
  if (kind !== 'couple' || !group) return KIND_RAT[kind];
  const sum = [...group.id].reduce((n, ch) => n + ch.charCodeAt(0), 0);
  return KIND_RATS.couple[sum % KIND_RATS.couple.length];
}

/**
 * Each rat's share of a new expense by the group's default split, as typed into the form's shares (by name), or
 * null to split equally: when there's no default, or it doesn't cover everyone on the group now.
 */
export function defaultShares(split: DefaultSplit | undefined, people: string[]): Record<string, string> | null {
  if (!split || people.length === 0) return null;
  const lower = new Map(Object.entries(split).map(([n, w]) => [n.toLowerCase(), w]));
  const weights = people.map((n) => lower.get(n.toLowerCase()));
  // Someone at 0 is fine (100 / 0): they're just not on it. Someone the split doesn't know isn't.
  if (weights.some((w) => w === undefined || !(w >= 0)) || !weights.some((w) => w! > 0)) return null;
  // Everyone the same is just an equal split.
  if (weights.every((w) => w === weights[0])) return null;
  return Object.fromEntries(people.map((n, i) => [n, String(weights[i])]));
}

/** Each rat's percent of the usual split, as typed, by name. */
export type Percents = Record<string, string>;

/** An even split in whole percents, the odd ones to the first rats: 34 / 33 / 33. */
export function evenPercents(people: string[]): Percents {
  const base = Math.floor(100 / Math.max(1, people.length));
  return Object.fromEntries(people.map((n, i) => [n, String(base + (i < 100 - base * people.length ? 1 : 0))]));
}

/** What the typed percents come to, to two decimals. */
export const percentTotal = (percents: Percents, people: string[]) =>
  +people.reduce((sum, n) => sum + (parseAmount(percents[n] ?? '') || 0), 0).toFixed(2);

/** Why percents can't be kept yet, or null when they add up (or it's split equally). */
export function percentsError(percents: Percents | null, people: string[]): string | null {
  if (!percents || people.length === 0) return null;
  const total = percentTotal(percents, people);
  return Math.abs(total - 100) > 0.005 ? `The split adds up to ${total}%, not 100%.` : null;
}

/** The typed percents as the group keeps them; unset = equally. */
export const splitFromPercents = (percents: Percents | null, people: string[]): DefaultSplit | undefined =>
  (percents && people.length > 0 ? Object.fromEntries(people.map((n) => [n, parseAmount(percents[n] ?? '') || 0])) : undefined);

/** A group's usual split as percents to edit, or null when its expenses start out split equally. */
export function percentsFrom(split: DefaultSplit | undefined, people: string[]): Percents | null {
  const shares = defaultShares(split, people);
  if (!shares) return null;
  const weights = people.map((n) => Number(shares[n]));
  const sum = weights.reduce((a, w) => a + w, 0);
  const percents = weights.map((w) => Math.round((w / sum) * 10000) / 100);
  // Rounding's leftover goes to the biggest, so it opens adding up to 100.
  const biggest = percents.indexOf(Math.max(...percents));
  percents[biggest] += 100 - percents.reduce((a, p) => a + p, 0);
  return Object.fromEntries(people.map((n, i) => [n, String(+percents[i].toFixed(2))]));
}

/** The default split with one rat renamed (linking a rat to an account renames them on the group). */
export function renameInSplit(split: DefaultSplit | undefined, from: string, to: string): DefaultSplit | undefined {
  if (!split) return split;
  return Object.fromEntries(Object.entries(split).map(([n, w]) => [n.toLowerCase() === from.toLowerCase() ? to : n, w]));
}

/** What an ongoing group's row says where a trip's dates go. */
export const HOME_WHEN = 'Ongoing';
