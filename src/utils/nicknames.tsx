import { createContext, useContext } from 'react';
import { useSplitStore } from '@/store/useSplitStore';
import { sameName } from '@/utils/sortPeople';

/**
 * Nicknames are yours alone: a nickname you give a rat (Edit rat) is how *you* see them on bills, groups and
 * receipts, on this account. Everyone else — the rat themselves included — still sees the name on the record.
 *
 * So a nickname is only ever applied where a name is drawn, never written into a bill, a group or anything
 * sent: records, sync, reminder and share text all keep the real name. Anything snapshotted to share as an
 * image is drawn inside `RealNamesOnly`, which turns nicknames off for everything under it.
 */
const RealNames = createContext(false);

export function RealNamesOnly({ on = true, children }: { on?: boolean; children: React.ReactNode }) {
  return <RealNames.Provider value={on}>{children}</RealNames.Provider>;
}

/** `nick(name)`: the nickname you gave the rat who goes by `name`, or `name` itself. */
export function useNickname(): (name: string) => string {
  const friends = useSplitStore((s) => s.friends);
  const realOnly = useContext(RealNames);
  return (name: string) => {
    if (realOnly || !name) return name;
    return friends.find((f) => f.nickname && sameName(f.name, name))?.nickname ?? name;
  };
}
