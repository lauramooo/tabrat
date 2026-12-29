import { useSplitStore } from '@/store/useSplitStore';
import type { Settlement } from '@/utils/calculator';
import { fromNames, toNames } from '@/utils/households';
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
  /** Every account on the other side: more than one when it's a household whose rats are on Tab Rat. */
  userIds: string[];
  /** The same accounts, each with its rat's name on this item. */
  accounts: { name: string; userId: string }[];
  /** The trip/home/bill's share code, so a guest can be invited to join and be remindable. */
  joinCode?: string;
}

type DebtItem = Omit<MyDebt, 'key' | 'debt' | 'userId' | 'userIds' | 'accounts'> & { links: Record<string, string | undefined> };

/** Every debt the user owes or is owed (and, with `others`, the ones between two other rats) on one item. */
function debtsOn({ links, ...item }: DebtItem, settlement: Settlement[], me: string, out: ItemDebts, others = false) {
  const linked = (name: string) => Object.entries(links).find(([n]) => sameName(n, name))?.[1];
  for (const debt of settlement) {
    const mine = sameName(debt.from, me);
    const toMe = sameName(debt.to, me);
    if (!mine && !toMe && !others) continue;
    const accounts = (mine ? toNames(debt) : fromNames(debt)).flatMap((name) => { const userId = linked(name); return userId ? [{ name, userId }] : []; });
    const userIds = accounts.map((a) => a.userId);
    (mine ? out.iOwe : toMe ? out.owedToMe : out.others).push({
      ...item, debt, key: `${item.itemId}:${debt.from}→${debt.to}`,
      userId: userIds[0], userIds, accounts,
    });
  }
}

export type ItemDebts = { owedToMe: MyDebt[]; iOwe: MyDebt[]; /** Between two other rats on it. */ others: MyDebt[] };

/** The trips, homes and bills behind Home's balance card, each with who's linked to an account. */
function useDebtItems(balances: ReturnType<typeof useMyBalances>) {
  const friends = useSplitStore((s) => s.friends);
  const { trips, homes, bills } = balances;
  return [
    ...trips.map(({ trip, currency, settlement }) => ({ settlement, item: {
      kind: 'trip' as const, itemId: trip.id, itemName: trip.name, currency,
      people: trip.people ?? [], links: trip.personLinks ?? {}, joinCode: trip.joinCode,
    } })),
    ...homes.map(({ home, currency, settlement }) => ({ settlement, item: {
      kind: 'home' as const, itemId: home.id, itemName: home.name, currency,
      people: home.members, links: home.personLinks ?? {}, joinCode: home.joinCode,
    } })),
    ...bills.map(({ bill, currency, settlement }) => ({ settlement, item: {
      kind: 'bill' as const, itemId: bill.id, itemName: bill.restaurantName || 'Receipt', currency,
      people: bill.people, joinCode: bill.joinCode,
      links: Object.fromEntries((bill.fullPeople ?? []).map((p) => [p.name, p.userId ?? friends.find((f) => sameName(f.name, p.name))?.userId])),
    } })),
  ];
}

/** Every debt behind Home's balance card, split into what's owed to the user and what they owe. */
export function useMyDebts(balances: ReturnType<typeof useMyBalances>) {
  const me = useMyName();
  const items = useDebtItems(balances);
  const out: ItemDebts = { owedToMe: [], iOwe: [], others: [] };
  if (!me) return { owedToMe: out.owedToMe, iOwe: out.iOwe };
  for (const { item, settlement } of items) debtsOn(item, settlement, me, out);
  return { owedToMe: out.owedToMe, iOwe: out.iOwe };
}

/**
 * Every open debt on one trip, home or bill, for its Settle up sheet: yours both ways, and the ones between two other
 * rats. `settlement` stands in for the one Home counts (a home's Balance on another month).
 */
export function useItemDebts(balances: ReturnType<typeof useMyBalances>, itemId: string | null | undefined, settlement?: Settlement[]): ItemDebts {
  const me = useMyName();
  const items = useDebtItems(balances);
  const out: ItemDebts = { owedToMe: [], iOwe: [], others: [] };
  const found = items.find((x) => x.item.itemId === itemId);
  if (me && found) debtsOn(found.item, settlement ?? found.settlement, me, out, true);
  return out;
}
