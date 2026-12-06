import { useSplitStore } from '@/store/useSplitStore';
import type { Settlement } from '@/utils/calculator';
import { sameName, useMyName } from '@/utils/sortPeople';
import type { useMyBalances } from '@/utils/useMyBalances';

/** One open debt between the device user and somebody else, and the trip, home or bill it's on. */
export interface MyDebt {
  key: string;
  kind: 'trip' | 'home' | 'bill';
  itemId: string;
  itemName: string;
  currency: string;
  debt: Settlement;
  /** Everyone on it, in avatar-color order. */
  people: string[];
  /** The other person's account; unset = a guest, who can't be sent anything in the app. */
  userId?: string;
  /** The trip/home/bill's share code, so a guest can be invited to join and be remindable. */
  joinCode?: string;
}

/** Every debt behind Home's balance card, split into what's owed to the user and what they owe. */
export function useMyDebts({ trips, homes, bills }: ReturnType<typeof useMyBalances>) {
  const me = useMyName();
  const friends = useSplitStore((s) => s.friends);
  const linked = (links: Record<string, string | undefined>, name: string) =>
    Object.entries(links).find(([n]) => sameName(n, name))?.[1];

  const items = [
    ...trips.map(({ trip, currency, settlement }) => ({
      kind: 'trip' as const, itemId: trip.id, itemName: trip.name, currency, settlement,
      people: trip.people ?? [], links: trip.personLinks ?? {}, joinCode: trip.joinCode,
    })),
    ...homes.map(({ home, currency, settlement }) => ({
      kind: 'home' as const, itemId: home.id, itemName: home.name, currency, settlement,
      people: home.members, links: home.personLinks ?? {}, joinCode: home.joinCode,
    })),
    ...bills.map(({ bill, currency, settlement }) => ({
      kind: 'bill' as const, itemId: bill.id, itemName: bill.restaurantName || 'Receipt', currency, settlement,
      people: bill.people, joinCode: bill.joinCode,
      links: Object.fromEntries((bill.fullPeople ?? []).map((p) => [p.name, p.userId ?? friends.find((f) => sameName(f.name, p.name))?.userId])),
    })),
  ];

  const owedToMe: MyDebt[] = [];
  const iOwe: MyDebt[] = [];
  if (!me) return { owedToMe, iOwe };
  for (const { settlement, links, ...item } of items) {
    for (const debt of settlement) {
      const mine = sameName(debt.from, me);
      if (!mine && !sameName(debt.to, me)) continue;
      (mine ? iOwe : owedToMe).push({
        ...item, debt, key: `${item.itemId}:${debt.from}→${debt.to}`,
        userId: linked(links, mine ? debt.to : debt.from),
      });
    }
  }
  return { owedToMe, iOwe };
}
