import { useState } from 'react';
import { useSplitStore } from '@/store/useSplitStore';
import type { ActivityItem, SettlePayment } from '@/types';
import { fmt } from '@/utils/calculator';
import { membersOf, type Households } from '@/utils/households';
import { sameName, useMyName } from '@/utils/sortPeople';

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
 * A payment someone else recorded to you — in the app, or by saying "I paid" on a group's view-only web link. It
 * counts at once (nothing waits to be confirmed); this is the heads-up, closed with its X or answered with
 * "I wasn't paid" (which takes the payment off).
 */
export interface PaymentNotice {
  id: string; from: string; amount: number; currency: string;
  /** When it was recorded (ISO). */
  date: string;
  group: { type: 'trip' | 'home'; id: string; name: string };
  /** The payment as it was, to put back if "I wasn't paid" is undone. */
  payment: SettlePayment & ({ tripId: string } | { homeId: string });
}

// A payment older than this doesn't raise a notice: the heads-up is for what just happened.
const NOTICE_DAYS = 30;

/**
 * Every payment someone else recorded to you in the last month that you haven't closed or answered, newest first.
 * Home's balance cards and the Activity tab read this.
 */
export function usePaymentNotices(): PaymentNotice[] {
  const { trips, homes, tripPayments, homePayments, dismissedPaymentNotices } = useSplitStore();
  const me = useMyName();
  // Fixed when the screen first draws: a day's edge needn't tick.
  const [now] = useState(Date.now);
  if (!me) return [];
  const since = now - NOTICE_DAYS * 24 * 60 * 60 * 1000;
  const dismissed = new Set(dismissedPaymentNotices ?? []);
  // To you, recorded by someone else (or on the link), not let go, recent, and not closed yet.
  // Yours too when it went to someone you share money with there, unless one of you recorded it or it's between you.
  const isUs = (households: Households | undefined, name?: string) => !!name && membersOf(households, me, me).some((n) => sameName(n, name));
  const wanted = (p: SettlePayment, households?: Households) => isUs(households, p.to) && !isUs(households, p.from) && p.method !== 'forgiven' && !dismissed.has(p.id)
    && (p.viaLink || (!!p.recordedBy && !isUs(households, p.recordedBy))) && new Date(p.date).getTime() >= since;
  const out: PaymentNotice[] = [];
  for (const p of tripPayments ?? []) {
    const g = trips.find((t) => t.id === p.tripId);
    if (g && wanted(p, g.households)) out.push({ id: p.id, from: p.from, amount: p.amount, currency: g.currency ?? 'USD', date: p.date, group: { type: 'trip', id: g.id, name: g.name }, payment: p });
  }
  for (const p of homePayments ?? []) {
    const g = homes.find((h) => h.id === p.homeId);
    if (g && wanted(p, g.households)) out.push({ id: p.id, from: p.from, amount: p.amount, currency: g.currency ?? 'USD', date: p.date, group: { type: 'home', id: g.id, name: g.name }, payment: p });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

/**
 * Everything on the Activity tab. A dot shows when someone
 * else did something that involves you since the page was last opened. What you did yourself
 * appears on the page but never on the bell.
 */
export function useActivity() {
  const { activity, activitySeenAt } = useSplitStore();
  // Payments someone else recorded to you, not closed yet (they're on the bell's count).
  const needsYou: NeedsYouItem[] = usePaymentNotices().map((c) => ({
    id: c.id, text: `${c.from} says they paid you ${fmt(c.amount, c.currency)}`, group: c.group.name, date: c.date,
    target: { type: c.group.type, id: c.group.id },
  }));

  const items: ActivityItem[] = (activity ?? []).filter((a) => !a.hidden);
  const isNew = (a: ActivityItem) => a.at > (activitySeenAt ?? 0);
  const isUnseen = (a: ActivityItem) => a.tier === 'involves' && isNew(a);
  const unseen = items.filter(isUnseen).length;

  return { needsYou, items, isNew, isUnseen, badge: needsYou.length, dot: needsYou.length === 0 && unseen > 0 };
}
