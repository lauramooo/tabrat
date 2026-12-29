import { supabase } from '@/lib/supabase';
import { syncUserId } from '@/lib/sync';
import { useSplitStore } from '@/store/useSplitStore';
import { fmt } from '@/utils/calculator';
import { errorMessage } from '@/utils/errors';
import { fromNames, togetherName } from '@/utils/households';
import type { MyDebt } from '@/utils/useMyDebts';

/** Whether a reminder for this debt can be delivered in the app. */
export const canRemind = (d: MyDebt) => !!syncUserId && remindTo(d).length > 0;

const activityTarget = (kind: MyDebt['kind'], id: string) => (kind === 'bill' ? undefined : { type: kind, id });

/** Everyone a nudge about this debt goes to: each of a household's rats on Tab Rat. */
const remindTo = (d: MyDebt) => d.userIds.filter((id) => id !== syncUserId);

/** Sends each debtor their reminder and logs it on your own Activity page. Throws if it didn't send. */
export async function sendReminders(debts: MyDebt[], myName: string) {
  const { error } = await supabase.from('reminders').insert(debts.flatMap((d) => remindTo(d).map((to_user) => ({
    to_user, kind: d.kind, item_id: d.itemId, item_name: d.itemName,
    from_name: myName, amount: d.debt.amount, currency: d.currency,
  }))));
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
    title: `You asked ${to.name} how to pay them`, sub: to.itemName, amount: to.amount, currency,
  });
}

/** Today's ask on your own Activity page — while it's there, asking that rat again today is held back (the server allows one a day). */
export const askedPayAppId = (userId: string) => `askpay:${userId}:${new Date().toDateString()}`;

/**
 * Ask how to pay on a rat's page (when they have no pay app): a notification on their Activity page saying you'd like to know how to pay them,
 * opening Settings → Money. Not about any bill (kind 'rat'). Logged on yours. Throws if it didn't send.
 */
export async function askForPayApp(to: { userId: string; name: string }, myName: string) {
  const { error } = await supabase.from('reminders').insert({
    to_user: to.userId, kind: 'rat', item_id: syncUserId, item_name: 'Your pay app',
    from_name: myName, amount: 0, currency: useSplitStore.getState().defaultCurrency, about: 'pay_info',
  });
  if (error) throw error;
  useSplitStore.getState().logActivity({
    id: askedPayAppId(to.userId), kind: 'payment', tier: 'self',
    text: `You asked ${to.name} to add a payment app`, title: `You asked ${to.name} for their pay app`, sub: 'So you know how to pay them',
  });
}

/** The id of today's reminder for a debt on your Activity page — while it's there, that bell is muted. */
export const remindedId = (d: MyDebt) => `${remindedPrefix(d)}${new Date().toDateString()}`;

/** What every reminder you've logged for a debt, on any day, starts its id with. */
export const remindedPrefix = (d: MyDebt) => `reminded:${d.key}:`;

function logReminded(d: MyDebt) {
  const who = togetherName(fromNames(d.debt));
  useSplitStore.getState().logActivity({
    id: remindedId(d), kind: 'payment', tier: 'self', target: activityTarget(d.kind, d.itemId),
    text: `You reminded ${who} to settle ${fmt(d.debt.amount, d.currency)} for ${d.itemName}`,
    title: `You nudged ${who}`, sub: d.itemName, amount: d.debt.amount, currency: d.currency,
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
    if (r.kind === 'rat') {
      logActivity({
        id: `rem:${r.id}`, kind: 'payment', tier: 'involves', target: { type: 'payApps' }, who: r.from_name,
        text: `${r.from_name} asked you to add a payment app, so they know how to pay you`,
        title: `${r.from_name} asked for your pay app`, sub: 'Add one in Settings → Money',
      });
      continue;
    }
    logActivity({
      id: `rem:${r.id}`, kind: 'payment', tier: 'involves', target: joined ? activityTarget(r.kind, r.item_id) : undefined,
      text: r.about === 'invite'
        ? `${r.from_name} added you to ${r.item_name}`
        : r.about === 'pay_info'
        ? `${r.from_name} asked how you like to be paid for ${r.item_name} (${fmt(r.amount, r.currency)}) — add it in Settings → Money`
        : r.about === 'auto'
        ? `A friendly nudge from Tab Rat: ${fmt(r.amount, r.currency)} to ${r.from_name} for ${r.item_name}, whenever you can`
        : `${r.from_name} reminded you to settle ${fmt(r.amount, r.currency)} for ${r.item_name}`,
      who: r.from_name,
      ...(r.about === 'invite'
        ? { title: `${r.from_name} added you to ${r.kind === 'trip' ? 'a trip' : r.kind === 'home' ? 'a home' : 'a tab'}`, sub: r.item_name, amount: r.amount ?? undefined, currency: r.currency }
        : r.about === 'pay_info'
        ? { title: `${r.from_name} asked how to pay you`, sub: r.item_name, amount: r.amount, currency: r.currency }
        : r.about === 'auto'
        ? { title: 'A friendly nudge from Tab Rat', sub: `You owe ${r.from_name} ${fmt(r.amount, r.currency)}`, settle: true }
        : { title: `${r.from_name} nudged you`, sub: `You owe ${fmt(r.amount, r.currency)}`, settle: true }),
    });
  }
}
