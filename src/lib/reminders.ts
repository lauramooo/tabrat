import { supabase } from '@/lib/supabase';
import { syncUserId } from '@/lib/sync';
import { useSplitStore } from '@/store/useSplitStore';
import { fmt } from '@/utils/calculator';
import { errorMessage } from '@/utils/errors';
import type { MyDebt } from '@/utils/useMyDebts';

/** Whether a reminder for this debt can be delivered in the app. */
export const canRemind = (d: MyDebt) => !!syncUserId && !!d.userId && d.userId !== syncUserId;

const activityTarget = (kind: MyDebt['kind'], id: string) => (kind === 'bill' ? undefined : { type: kind, id });

/** Sends each debtor their reminder and logs it on your own Activity page. Throws if it didn't send. */
export async function sendReminders(debts: MyDebt[], myName: string) {
  const { error } = await supabase.from('reminders').insert(debts.map((d) => ({
    to_user: d.userId, kind: d.kind, item_id: d.itemId, item_name: d.itemName,
    from_name: myName, amount: d.debt.amount, currency: d.currency,
  })));
  if (error) throw error;
  for (const d of debts) logReminded(d);
}

/** Asks someone on Tab Rat how they like to be paid — a notification on their Activity page — and logs it on yours. Throws if it didn't send. */
export async function requestPayInfo(to: { userId: string; name: string; amount: number; itemId: string; itemName: string; /** What `itemId` is: a bill unless said. */ kind?: MyDebt['kind']; currency?: string }, myName: string) {
  const kind = to.kind ?? 'bill';
  const currency = to.currency ?? useSplitStore.getState().defaultCurrency;
  const { error } = await supabase.from('reminders').insert({
    to_user: to.userId, kind, item_id: to.itemId, item_name: to.itemName,
    from_name: myName, amount: to.amount, currency, about: 'pay_info',
  });
  if (error) throw error;
  useSplitStore.getState().logActivity({
    id: `payinfo:${to.itemId}:${to.name}:${new Date().toDateString()}`, kind: 'payment', tier: 'self', target: activityTarget(kind, to.itemId),
    text: `You asked ${to.name} how they like to be paid for ${to.itemName}`,
  });
}

/** The id of today's reminder for a debt on your Activity page — while it's there, that bell is muted. */
export const remindedId = (d: MyDebt) => `${remindedPrefix(d)}${new Date().toDateString()}`;

/** What every reminder you've logged for a debt, on any day, starts its id with. */
export const remindedPrefix = (d: MyDebt) => `reminded:${d.key}:`;

function logReminded(d: MyDebt) {
  useSplitStore.getState().logActivity({
    id: remindedId(d), kind: 'payment', tier: 'self', target: activityTarget(d.kind, d.itemId),
    text: `You reminded ${d.debt.from} to settle ${fmt(d.debt.amount, d.currency)} for ${d.itemName}`,
  });
}

/** Puts reminders other people sent you on your Activity page; each is only logged once. */
export async function pullReminders() {
  if (!syncUserId) return;
  const monthAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await supabase.from('reminders').select('*')
    .eq('to_user', syncUserId).gt('created_at', monthAgo).order('created_at');
  if (error) { console.warn('[reminders]', errorMessage(error, String(error))); return; }
  const { trips, homes, logActivity } = useSplitStore.getState();
  for (const r of data ?? []) {
    // Linked on a trip or home but not joined to it: there's no page to open.
    const joined = (r.kind === 'trip' ? trips : r.kind === 'home' ? homes : []).some((g) => g.id === r.item_id);
    logActivity({
      id: `rem:${r.id}`, kind: 'payment', tier: 'involves', target: joined ? activityTarget(r.kind, r.item_id) : undefined,
      text: r.about === 'invite'
        ? `${r.from_name} added you to ${r.item_name}`
        : r.about === 'pay_info'
        ? `${r.from_name} asked how you like to be paid for ${r.item_name} (${fmt(r.amount, r.currency)}) — add it under Account → pay preferences`
        : `${r.from_name} reminded you to settle ${fmt(r.amount, r.currency)} for ${r.item_name}`,
    });
  }
}
