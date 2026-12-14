import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Screens that stay mounted (the Home and Tabs tabs) must see a new name/photo the moment it's
// saved, not just on their next mount — so settings.tsx's storage writes announce the key here.
const profileListeners = new Set<(key: string) => void>();
export function notifyProfileChange(key: string) {
  profileListeners.forEach((fn) => fn(key));
}

// Last value read per key, so a newly mounted screen starts with it instead of flashing empty.
const lastRead = new Map<string, string | null>();

function useProfileValue(key: string): string | null {
  const [value, setValue] = useState<string | null>(lastRead.get(key) ?? null);
  useEffect(() => {
    const read = async () => {
      try {
        const v = Platform.OS === 'web' ? localStorage.getItem(key) : await AsyncStorage.getItem(key);
        lastRead.set(key, v || null);
        setValue(v || null);
      } catch {}
    };
    read();
    const onChange = (changed: string) => { if (changed === key) read(); };
    profileListeners.add(onChange);
    return () => { profileListeners.delete(onChange); };
  }, [key]);
  return value;
}

export function useMyName(): string {
  return useProfileValue('profile_username') ?? '';
}

/** The current device user's own username (without the @), once they've picked one. */
export function useMyHandle(): string | null {
  return useProfileValue('profile_handle');
}

/** The current device user's own profile photo URI, if they've set one — read from the same
 * storage key settings.tsx/me.tsx write to. Lets any avatar recognize "this is me" and show
 * the real photo instead of a colored initials circle, without every call site wiring it up. */
export function useMyPhoto(): string | null {
  return useProfileValue('profile_photo');
}

// me first, then alphabetical. works for string[] and { name: string }[]
export function sortWithMeFirst(items: string[], myName?: string | null): string[];
export function sortWithMeFirst<T extends { name: string }>(items: T[], myName?: string | null): T[];
export function sortWithMeFirst(items: any[], myName?: string | null): any[] {
  const lo = myName?.toLowerCase();
  return [...items].sort((a, b) => {
    const an: string = typeof a === 'string' ? a : a.name;
    const bn: string = typeof b === 'string' ? b : b.name;
    if (lo && an.toLowerCase() === lo) return -1;
    if (lo && bn.toLowerCase() === lo) return 1;
    return an.localeCompare(bn);
  });
}

/** You first, everyone else in the order they were. Unlike sortWithMeFirst, nothing is re-sorted by name. */
export function meFirst<T>(items: T[], nameOf: (item: T) => string, myName?: string | null): T[] {
  const lo = myName?.trim().toLowerCase();
  if (!lo) return items;
  const mine = items.filter((x) => nameOf(x).trim().toLowerCase() === lo);
  return mine.length ? [...mine, ...items.filter((x) => !mine.includes(x))] : items;
}

/** Same person, ignoring case and stray spaces — "cj " on a bill is "CJ" on the trip. */
export function sameName(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/**
 * One person's share of an expense — from its per-person amounts, or an even split of the total
 * when an older record has none. 0 when they weren't on it.
 */
export function personShare(exp: { total: number; people: string[]; personAmounts?: Array<{ name: string; amount: number }> }, name: string): number {
  if (exp.personAmounts?.length) {
    return exp.personAmounts.filter((p) => sameName(p.name, name)).reduce((sum, p) => sum + p.amount, 0);
  }
  return exp.people.some((p) => sameName(p, name)) ? exp.total / exp.people.length : 0;
}

/** True when everyone on a standalone bill is also in this group, so it can be linked in. */
export function billFitsGroup(bill: { people: string[]; tripId?: string; homeId?: string }, members: string[]): boolean {
  if (bill.tripId || bill.homeId || bill.people.length === 0) return false;
  return bill.people.every((p) => members.some((m) => sameName(m, p)));
}
