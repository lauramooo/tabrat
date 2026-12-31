import { useEffect } from 'react';
import { create } from 'zustand';
import { supabase } from '@/lib/supabase';
import { syncNotifyPrefs, syncUserId } from '@/lib/sync';
import { errorMessage } from '@/utils/errors';
import { toNames } from '@/utils/households';
import { AUTO_REMIND_KEY, AUTO_REMIND_ME_KEY, getStorageItem, setStorageItem } from '@/utils/profileStorage';
import { andList, useMyName } from '@/utils/sortPeople';
import type { MyDebt } from '@/utils/useMyDebts';

/**
 * Auto-nudges (migration 0035): Tab Rat chasing debts, so you don't have to. Two settings for the account, both on
 * unless turned off (Settings → Notifications, migrations 0045 and 0046): Remind other rats, about what they owe you,
 * and Remind me, about what you owe (a row from you to yourself, which stands aside while the rat you owe has Tab Rat
 * reminding you). The server sends a friendly reminder a week apart, three at most, in the daytime (`next_at` carries
 * the local time of day picked here), the first a week after the debt shows up. A nudge by hand stands in for the
 * week's (migration 0047), and an open "I didn't have this" on the group holds them. Either side's app ends one once
 * the debt's gone.
 */
export interface AutoNudge {
  id: string;
  fromUser: string;
  toUser: string;
  kind: MyDebt['kind'];
  itemId: string;
  /** Who's owed, as the reminder says it. */
  fromName: string;
  amount: number;
  sentCount: number;
  maxSends: number;
  nextAt: string;
}

/** The two settings: Remind other rats (`them`) and Remind me (`me`). */
export type AutoRemind = { them: boolean; me: boolean };

/** The rows this account can see: the ones it set up (`fromUser`) and the ones about money it owes (`toUser`). Not saved on the phone.
 * `on` is the two settings, unknown (null) until this session's pull has read the rows. */
export const useAutoNudges = create<{ rows: AutoNudge[]; on: AutoRemind | null }>(() => ({ rows: [], on: null }));

/** The first send: a week from now at 11am, so they've had time to pay without being asked; this phone's time, and the job keeps that time of day for the later ones. */
function firstSendAt(now = new Date()) {
  const d = new Date(now);
  d.setDate(d.getDate() + 7);
  d.setHours(11, 0, 0, 0);
  return d.toISOString();
}

// One upkeep at a time: Home re-renders while one is still talking to the server.
let upkeepRunning = false;
// Rows already asked for this session. Once each: if the other side's app ends one (it sees the debt as gone), making it
// again would have the two going back and forth.
const tried = new Set<string>();

const rowKey = (kind: string, itemId: string, toUser: string) => `${kind}:${itemId}:${toUser}`;

/** Whether a row stays, going by the settings. Another rat's nudges to you are up to them. */
const wanted = (on: AutoRemind, fromUser: string, toUser: string) =>
  fromUser !== syncUserId || (toUser === syncUserId ? on.me : on.them);

/** Reads the rows again (on every pull). */
export async function pullAutoNudges() {
  const me = syncUserId;
  if (!me) { tried.clear(); useAutoNudges.setState({ rows: [], on: null }); return; }
  // Never in the way of the pull it runs after: a failed read just leaves the rows as they were.
  let data: any[] | null = null;
  try {
    const res = await supabase.from('auto_nudges').select('*').or(`from_user.eq.${me},to_user.eq.${me}`);
    if (res.error) throw res.error;
    data = res.data;
  } catch (e) {
    console.warn('[autoNudges]', errorMessage(e, String(e)));
    return;
  }
  const [them, mine] = await Promise.all([getStorageItem(AUTO_REMIND_KEY), getStorageItem(AUTO_REMIND_ME_KEY)]);
  const on: AutoRemind = { them: them !== '0', me: mine !== '0' };
  useAutoNudges.setState({
    on,
    // Just turned off, with the server still to hear: yours are as good as gone.
    rows: (data ?? []).filter((r) => wanted(on, r.from_user, r.to_user)).map((r) => ({
      id: r.id, fromUser: r.from_user, toUser: r.to_user, kind: r.kind, itemId: r.item_id, fromName: r.from_name, amount: Number(r.amount),
      sentCount: r.sent_count, maxSends: r.max_sends, nextAt: r.next_at,
    })),
  });
}

/** Turns Remind other rats or Remind me on or off, for the account. Off, the server drops its rows (migration 0046). */
export async function setAutoRemind(which: keyof AutoRemind, on: boolean) {
  await setStorageItem(which === 'them' ? AUTO_REMIND_KEY : AUTO_REMIND_ME_KEY, on ? '1' : '0');
  tried.clear();
  useAutoNudges.setState((s) => {
    const next = { them: true, me: true, ...s.on, [which]: on };
    // Still unknown before the first pull, which reads what was just kept.
    return { on: s.on && next, rows: s.rows.filter((r) => wanted(next, r.fromUser, r.toUser)) };
  });
  syncNotifyPrefs(which === 'them' ? { autoRemind: on } : { autoRemindMe: on });
}

/** A row of yours as it should be, from the debts as they are now. */
type Due = { toUser: string; kind: MyDebt['kind']; itemId: string; itemName: string; fromName: string; amount: number; currency: string };

const cents = (n: number) => Math.round(n * 100) / 100;

/** Every row this account could have: one per rat who owes it, and one to itself per trip, home or bill it owes on. */
function dueRows(uid: string, myName: string, owedToMe: MyDebt[], iOwe: MyDebt[]) {
  const due = new Map<string, Due>();
  const base = (d: MyDebt) => ({ kind: d.kind, itemId: d.itemId, itemName: d.itemName.slice(0, 200), currency: d.currency });
  for (const d of owedToMe) {
    for (const toUser of d.userIds) {
      if (toUser !== uid) due.set(rowKey(d.kind, d.itemId, toUser), { ...base(d), toUser, fromName: (myName || 'A rat').slice(0, 100), amount: cents(d.debt.amount) });
    }
  }
  // Owed to several rats on one item: one reminder, for all of it, naming them all.
  for (const itemId of new Set(iOwe.map((d) => d.itemId))) {
    const debts = iOwe.filter((d) => d.itemId === itemId);
    const names = [...new Set(debts.flatMap((d) => toNames(d.debt)))];
    due.set(rowKey(debts[0].kind, itemId, uid), { ...base(debts[0]), toUser: uid, fromName: andList(names).slice(0, 100), amount: cents(debts.reduce((n, d) => n + d.debt.amount, 0)) });
  }
  return due;
}

/**
 * Keeps the rows true to what's owed: with Remind other rats on, every debt owed to you by someone on Tab Rat has one,
 * and with Remind me on, everything you owe. A debt that's gone ends its nudge (from either side), and one that's
 * changed sends the new amount. Mounted once, on Home, with the debts Home already works out.
 */
export function useAutoNudgeUpkeep(owedToMe: MyDebt[], iOwe: MyDebt[]) {
  const rows = useAutoNudges((s) => s.rows);
  const on = useAutoNudges((s) => s.on);
  const myName = useMyName();
  useEffect(() => {
    // Rows are only here once this session's pull has read them, which is also when the debts are the server's.
    const uid = syncUserId;
    if (!uid || !on) return;
    const due = dueRows(uid, myName, owedToMe, iOwe);
    const owe = new Set(iOwe.flatMap((d) => d.userIds.map((id) => rowKey(d.kind, d.itemId, id))));
    const gone: string[] = [];
    const changed: { id: string; amount: number; from_name: string }[] = [];
    const have = new Set<string>();
    for (const r of rows) {
      if (r.fromUser === uid) {
        const k = rowKey(r.kind, r.itemId, r.toUser);
        have.add(k);
        const d = due.get(k);
        if (!d) gone.push(r.id);
        else if (Math.abs(d.amount - r.amount) > 0.005 || (r.toUser === uid && d.fromName !== r.fromName)) changed.push({ id: r.id, amount: d.amount, from_name: d.fromName });
      } else if (r.toUser === uid && !owe.has(rowKey(r.kind, r.itemId, r.fromUser))) {
        gone.push(r.id);
      }
    }
    const missing = [...due].filter(([k, d]) => wanted(on, uid, d.toUser) && !have.has(k) && !tried.has(k) && d.amount > 0);
    if ((gone.length === 0 && changed.length === 0 && missing.length === 0) || upkeepRunning) return;
    upkeepRunning = true;
    void (async () => {
      try {
        if (gone.length) await supabase.from('auto_nudges').delete().in('id', gone);
        for (const { id, ...patch } of changed) await supabase.from('auto_nudges').update(patch).eq('id', id);
        // One at a time, so one the server won't take doesn't stop the rest. One already there (made on another phone) is
        // left as it is, not started over.
        for (const [k, d] of missing) {
          // Turned off, or signed out, since this began.
          const now = useAutoNudges.getState().on;
          if (syncUserId !== uid || !now) break;
          if (!wanted(now, uid, d.toUser)) continue;
          tried.add(k);
          const { error } = await supabase.from('auto_nudges').upsert({
            from_user: uid, to_user: d.toUser, kind: d.kind, item_id: d.itemId, item_name: d.itemName,
            from_name: d.fromName, amount: d.amount, currency: d.currency, next_at: firstSendAt(),
          }, { onConflict: 'from_user,to_user,kind,item_id', ignoreDuplicates: true });
          if (error) console.warn('[autoNudges]', error.message);
        }
        await pullAutoNudges();
      } catch (e) {
        console.warn('[autoNudges]', errorMessage(e, String(e)));
      } finally {
        upkeepRunning = false;
      }
    })();
  }, [rows, on, owedToMe, iOwe, myName]);
}
