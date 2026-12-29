import { C } from '@/constants/colors';
import type { DefaultSplit, GroupKind, Home, HomeKind, Trip, TripKind } from '@/types';

/**
 * The kinds of group, picked on Create a group. A kind is a preset: it fills in whether the group has dates or is
 * ongoing, and how a new expense is split, and every one of those can be changed. Ongoing decides the model
 * behind it: dates make a trip row (by day, closes when settled), ongoing a home row.
 *
 * Every place a group is drawn takes its colour and its name for itself from `groupLook`; its picture without a photo
 * is the party rat in its kind's colours (`GroupArt`) — never a plane or a house.
 */


export const GROUP_KINDS: GroupKind[] = ['trip', 'home', 'couple', 'event', 'other'];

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

/**
 * Each rat's share of a new expense by the group's default split, as typed into the form's shares (by name), or
 * null to split equally: when there's no default, or it doesn't cover everyone on the group now.
 */
export function defaultShares(split: DefaultSplit | undefined, people: string[]): Record<string, string> | null {
  if (!split || people.length === 0) return null;
  const lower = new Map(Object.entries(split).map(([n, w]) => [n.toLowerCase(), w]));
  const weights = people.map((n) => lower.get(n.toLowerCase()));
  if (weights.some((w) => !w || w <= 0)) return null;
  // Everyone the same is just an equal split.
  if (weights.every((w) => w === weights[0])) return null;
  return Object.fromEntries(people.map((n, i) => [n, String(weights[i])]));
}

/** The default split with one rat renamed (linking a rat to an account renames them on the group). */
export function renameInSplit(split: DefaultSplit | undefined, from: string, to: string): DefaultSplit | undefined {
  if (!split) return split;
  return Object.fromEntries(Object.entries(split).map(([n, w]) => [n.toLowerCase() === from.toLowerCase() ? to : n, w]));
}

/** What an ongoing group's row says where a trip's dates go. */
export const HOME_WHEN = 'Ongoing';
