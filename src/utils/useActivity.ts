import { useMemo } from 'react';
import { useSplitStore } from '@/store/useSplitStore';
import { fmt } from '@/utils/calculator';
import { sameName, useMyName } from '@/utils/sortPeople';
import type { ActivityItem } from '@/types';

/** Something waiting on the device user, worked out live so it disappears once they act on it. */
export interface NeedsYouItem {
  id: string;
  text: string;
  group: string;
  /** When the payment was recorded (ISO). */
  date: string;
  target: { type: 'trip' | 'home'; id: string };
}

/**
 * Everything behind Home's bell. A number on the bell counts what needs you (payments someone
 * marked as sent to you that you haven't confirmed); with none of those, a dot shows when someone
 * else did something that involves you since the page was last opened. What you did yourself
 * appears on the page but never on the bell.
 */
export function useActivity() {
  const me = useMyName();
  const { activity, activitySeenAt, tripPayments, homePayments, trips, homes } = useSplitStore();

  const needsYou = useMemo<NeedsYouItem[]>(() => {
    if (!me) return [];
    const waiting = (p: { to: string; recordedBy?: string; confirmed?: boolean }) =>
      p.confirmed === false && sameName(p.to, me) && !(p.recordedBy && sameName(p.recordedBy, me));
    return [
      ...(tripPayments ?? []).filter(waiting).flatMap((p) => {
        const trip = trips.find((t) => t.id === p.tripId);
        return trip ? [{
          id: `pay:${p.id}`, date: p.date, group: trip.name, target: { type: 'trip' as const, id: trip.id },
          text: `${p.from} says they settled ${fmt(p.amount, trip.currency)} with you`,
        }] : [];
      }),
      ...(homePayments ?? []).filter(waiting).flatMap((p) => {
        const home = homes.find((h) => h.id === p.homeId);
        return home ? [{
          id: `pay:${p.id}`, date: p.date, group: home.name, target: { type: 'home' as const, id: home.id },
          text: `${p.from} says they settled ${fmt(p.amount, home.currency)} with you`,
        }] : [];
      }),
    ];
  }, [me, tripPayments, homePayments, trips, homes]);

  const items: ActivityItem[] = activity ?? [];
  const isNew = (a: ActivityItem) => a.at > (activitySeenAt ?? 0);
  const isUnseen = (a: ActivityItem) => a.tier === 'involves' && isNew(a);
  const unseen = items.filter(isUnseen).length;

  return { needsYou, items, isNew, isUnseen, badge: needsYou.length, dot: needsYou.length === 0 && unseen > 0 };
}
