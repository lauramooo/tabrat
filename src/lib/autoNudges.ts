import { useEffect } from 'react';
import { create } from 'zustand';
import { supabase } from '@/lib/supabase';
import { syncUserId } from '@/lib/sync';
import { errorMessage } from '@/utils/errors';
import type { MyDebt } from '@/utils/useMyDebts';

/**
 * Auto-nudges (migration 0035): Tab Rat chasing a debt for you, so you don't have to. The person owed turns
 * it on; the server sends a friendly reminder a week apart, three at most, in the daytime (`next_at` carries
 * the local time of day picked here). The person who owes can hold them off — until payday, or for a week —
 * and an open "I didn't have this" on the group holds them too. Either side's app ends one once the debt's gone.
 */
export interface AutoNudge {
  id: string;
  fromUser: string;
  toUser: string;
  kind: MyDebt['kind'];
  itemId: string;
  amount: number;
  sentCount: number;
  maxSends: number;
  nextAt: string;
  pausedUntil?: string;
  pausedReason?: 'payday' | 'snooze';
}

/** The rows this account can see: the ones it set up (`fromUser`) and the ones about money it owes (`toUser`). Not saved on the phone. */
export const useAutoNudges = create<{ rows: AutoNudge[] }>(() => ({ rows: [] }));

/** The first send: tomorrow at 11am, this phone's time — the job keeps that time of day for the later ones. */
function firstSendAt(now = new Date()) {
  const d = new Date(now);
  d.setDate(d.getDate() + 1);
  d.setHours(11, 0, 0, 0);
  return d.toISOString();
}

// One upkeep at a time: Home re-renders while one is still talking to the server.
let upkeepRunning = false;

const rowKey = (kind: string, itemId: string, toUser: string) => `${kind}:${itemId}:${toUser}`;

/** Reads the rows again (on every pull). */
export async function pullAutoNudges() {
  const me = syncUserId;
  if (!me) { useAutoNudges.setState({ rows: [] }); return; }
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
  useAutoNudges.setState({
    rows: (data ?? []).map((r) => ({
      id: r.id, fromUser: r.from_user, toUser: r.to_user, kind: r.kind, itemId: r.item_id, amount: Number(r.amount),
      sentCount: r.sent_count, maxSends: r.max_sends, nextAt: r.next_at,
      pausedUntil: r.paused_until && new Date(r.paused_until) > new Date() ? r.paused_until : undefined,
      pausedReason: r.paused_reason ?? undefined,
    })),
  });
}

/** The auto-nudge for one debt owed to you, if there is one. */
export const nudgeFor = (rows: AutoNudge[], d: MyDebt) =>
  rows.find((r) => r.fromUser === syncUserId && d.userIds.includes(r.toUser) && r.kind === d.kind && r.itemId === d.itemId);

/** Starts (or stops) Tab Rat chasing these debts owed to you. Throws if it didn't save. */
export async function setAutoNudges(debts: MyDebt[], on: boolean, myName: string) {
  const me = syncUserId;
  // One per account: a household's rats each get theirs.
  const reachable = debts.flatMap((d) => d.userIds.filter((id) => !!me && id !== me).map((userId) => ({ ...d, userId })));
  if (!me || reachable.length === 0) return;
  if (on) {
    const { error } = await supabase.from('auto_nudges').upsert(reachable.map((d) => ({
      from_user: me, to_user: d.userId, kind: d.kind, item_id: d.itemId, item_name: d.itemName.slice(0, 200),
      from_name: (myName || 'A rat').slice(0, 100), amount: Math.round(d.debt.amount * 100) / 100, currency: d.currency,
      next_at: firstSendAt(), sent_count: 0,
    })), { onConflict: 'from_user,to_user,kind,item_id' });
    if (error) throw error;
  } else {
    for (const d of reachable) {
      const { error } = await supabase.from('auto_nudges').delete()
        .match({ from_user: me, to_user: d.userId, kind: d.kind, item_id: d.itemId });
      if (error) throw error;
    }
  }
  await pullAutoNudges();
}

/** Holds off the nudges about one trip/home/bill you owe on: until `until` (payday, or a week), or none (null). */
export async function pauseNudges(kind: MyDebt['kind'], itemId: string, until: Date | null, reason: 'payday' | 'snooze') {
  const { error } = await supabase.rpc('pause_nudges', { p_kind: kind, p_item: itemId, p_until: until?.toISOString() ?? null, p_reason: reason });
  if (error) throw error;
  await pullAutoNudges();
}

/**
 * Keeps the rows true to what's owed: a debt that's gone ends its nudge (from either side), and one that's
 * changed sends the new amount. Mounted once, on Home, with the debts Home already works out.
 */
export function useAutoNudgeUpkeep(owedToMe: MyDebt[], iOwe: MyDebt[]) {
  const rows = useAutoNudges((s) => s.rows);
  useEffect(() => {
    // Rows are only here once this session's pull has read them, which is also when the debts are the server's.
    const uid = syncUserId;
    if (!uid || rows.length === 0) return;
    const owed = new Map(owedToMe.flatMap((d) => d.userIds.map((id) => [rowKey(d.kind, d.itemId, id), d] as const)));
    const owe = new Set(iOwe.flatMap((d) => d.userIds.map((id) => `${d.kind}:${d.itemId}:${id}`)));
    const gone: string[] = [];
    const changed: { id: string; amount: number }[] = [];
    for (const r of rows) {
      if (r.fromUser === uid) {
        const d = owed.get(rowKey(r.kind, r.itemId, r.toUser));
        if (!d) gone.push(r.id);
        else if (Math.abs(d.debt.amount - r.amount) > 0.005) changed.push({ id: r.id, amount: Math.round(d.debt.amount * 100) / 100 });
      } else if (r.toUser === uid && !owe.has(`${r.kind}:${r.itemId}:${r.fromUser}`)) {
        gone.push(r.id);
      }
    }
    if ((gone.length === 0 && changed.length === 0) || upkeepRunning) return;
    upkeepRunning = true;
    void (async () => {
      try {
        if (gone.length) await supabase.from('auto_nudges').delete().in('id', gone);
        for (const c of changed) await supabase.from('auto_nudges').update({ amount: c.amount }).eq('id', c.id);
        await pullAutoNudges();
      } catch (e) {
        console.warn('[autoNudges]', errorMessage(e, String(e)));
      } finally {
        upkeepRunning = false;
      }
    })();
  }, [rows, owedToMe, iOwe]);
}
