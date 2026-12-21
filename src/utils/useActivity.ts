import { useSplitStore } from '@/store/useSplitStore';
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
 * Everything behind Home's bell. A dot shows when someone
 * else did something that involves you since the page was last opened. What you did yourself
 * appears on the page but never on the bell.
 */
export function useActivity() {
  const { activity, activitySeenAt } = useSplitStore();

  // Nothing waits on you any more: a payment someone records counts as settled without being confirmed.
  const needsYou: NeedsYouItem[] = [];

  const items: ActivityItem[] = activity ?? [];
  const isNew = (a: ActivityItem) => a.at > (activitySeenAt ?? 0);
  const isUnseen = (a: ActivityItem) => a.tier === 'involves' && isNew(a);
  const unseen = items.filter(isUnseen).length;

  return { needsYou, items, isNew, isUnseen, badge: needsYou.length, dot: needsYou.length === 0 && unseen > 0 };
}
