import { AppState } from 'react-native';
import type { RealtimeChannel } from '@supabase/supabase-js';

import { AUTO_REMIND_KEY, AUTO_REMIND_ME_KEY, DEFAULT_PAY_APP_KEY, getStorageItem, NOTIFY_INVITES_KEY, NOTIFY_NUDGES_KEY, NOTIFY_SCAN_KEY, PAYMENT_HANDLES_KEY, PROFILE_HANDLE_KEY, PROFILE_PHOTO_KEY, PROFILE_USERNAME_KEY, setStorageItem } from '@/utils/profileStorage';
import { refreshAccountNames, refreshAccountPhotos } from '@/lib/accountPhotos';
import { flushOutbox, keepPending, markPulled, pendingRows, useSyncStore } from '@/lib/outbox';
import { uploadPendingReceiptPhotos } from '@/lib/receiptPhotos';
import { pullAutoNudges } from '@/lib/autoNudges';
import { pullReminders } from '@/lib/reminders';
import { supabase } from '@/lib/supabase';
import { isUploadedUrl, setSyncUserId, setSyncUserName, syncProfilePayMethods, syncUserId } from '@/lib/sync';
import { useSplitStore } from '@/store/useSplitStore';
import type { Dispute, ExtraCharge, Home, Payer, PaymentMethod, PaymentStatus, Person, ReceiptItem, Revision, SettlePayment, SplitRecord, Trip } from '@/types';
import { fmt } from '@/utils/calculator';
import { errorMessage } from '@/utils/errors';
import { sameName } from '@/utils/sortPeople';

/**
 * How you like to be paid lives on this device and on your account, and others only ever see the account's.
 * Saved here before it was uploaded (signed out, or before pay methods synced), or with no starred app
 * (which the account's lookup leaves out), it never reached anyone: the account is caught up now. A new
 * device with none of its own takes the account's.
 */
async function reconcilePayMethods(profile: { pay_handles?: Record<string, string> | null; default_pay_app?: string | null }) {
  const filled = (h: Record<string, string> | null | undefined) => Object.values(h ?? {}).some((v) => !!v?.trim());
  let local: Record<string, string> = {};
  try { local = JSON.parse((await getStorageItem(PAYMENT_HANDLES_KEY)) ?? '{}'); } catch { /* none saved */ }
  const localDefault = (await getStorageItem(DEFAULT_PAY_APP_KEY)) || null;
  if (filled(local) && (!filled(profile.pay_handles) || !profile.default_pay_app)) {
    syncProfilePayMethods(local, localDefault);
  } else if (!filled(local) && filled(profile.pay_handles)) {
    await setStorageItem(PAYMENT_HANDLES_KEY, JSON.stringify(profile.pay_handles));
    if (profile.default_pay_app) await setStorageItem(DEFAULT_PAY_APP_KEY, profile.default_pay_app);
  }
}

type PulledState = Pick<ReturnType<typeof useSplitStore.getState>, 'trips' | 'homes' | 'history' | 'tripPayments' | 'homePayments'>;

// Compares what a pull brought in against what this device had and logs what other people did in
// groups you were already in: new expenses, payments that involve you, and your payments getting
// confirmed. Payments waiting on you aren't logged: they show up on the bell as "needs you".
function logOthersActivity(prev: PulledState, next: PulledState, userId: string, myName: string) {
  const { logActivity } = useSplitStore.getState();
  const isMe = (n?: string) => !!n && !!myName && sameName(n, myName);
  const knownGroups = new Set([...prev.trips.map((t) => t.id), ...prev.homes.map((h) => h.id)]);
  const prevRecords = new Set(prev.history.map((r) => r.id));
  const prevPayments = new Map([...prev.tripPayments, ...(prev.homePayments ?? [])].map((p) => [p.id, p]));

  const groupOf = (tripId?: string, homeId?: string) => {
    if (tripId) { const t = next.trips.find((x) => x.id === tripId); return t && { id: tripId, type: 'trip' as const, name: t.name, currency: t.currency }; }
    if (homeId) { const h = next.homes.find((x) => x.id === homeId); return h && { id: homeId, type: 'home' as const, name: h.name, currency: h.currency }; }
    return undefined;
  };

  for (const r of next.history) {
    const g = groupOf(r.tripId, r.homeId);
    if (!g || !knownGroups.has(g.id) || prevRecords.has(r.id) || r.ownerId === userId) continue;
    logActivity({
      id: `exp:${r.id}`, kind: 'expense', tier: 'involves', target: { type: g.type, id: g.id },
      text: `New expense in ${g.name}: ${r.restaurantName || 'Expense'}, ${fmt(r.total, r.currency ?? g.currency)}`,
      title: r.restaurantName || 'Expense', sub: g.name, amount: r.total, currency: r.currency ?? g.currency,
    });
  }

  const payments = [
    ...next.tripPayments.map((p) => ({ p, g: groupOf(p.tripId, undefined) })),
    ...(next.homePayments ?? []).map((p) => ({ p, g: groupOf(undefined, p.homeId) })),
  ];
  for (const { p, g } of payments) {
    if (!g || !knownGroups.has(g.id)) continue;
    const before = prevPayments.get(p.id);
    const target = { type: g.type, id: g.id };
    if (!before && p.viaLink && p.confirmed === false && isMe(p.to)) {
      logActivity({
        id: `linkpay:${p.id}`, kind: 'payment', tier: 'involves', target,
        text: `${p.from} says they paid you ${fmt(p.amount, g.currency)} in ${g.name} — confirm it on Balance`,
        title: `${p.from} says they paid you`, sub: `${g.name} · confirm on Balance`, who: p.from, amount: p.amount, currency: g.currency, incoming: true,
      });
      continue;
    }
    if (!before) {
      // A debt let go tells nobody; one said to be paid on the web link waits on the bell as "needs you".
      if (isMe(p.recordedBy) || p.confirmed === false || p.method === 'forgiven' || !(isMe(p.from) || isMe(p.to))) continue;
      logActivity({
        id: `paylog:${p.id}`, kind: 'payment', tier: 'involves', target,
        text: `${p.recordedBy ?? p.to} marked ${fmt(p.amount, g.currency)} paid from ${p.from} to ${p.to} in ${g.name}`,
        title: `${p.from} paid ${isMe(p.to) ? 'you' : p.to}`, sub: isMe(p.to) ? undefined : 'Settled', who: isMe(p.from) ? undefined : p.from,
        amount: p.amount, currency: g.currency, incoming: isMe(p.to),
      });
    } else if (before.confirmed === false && p.confirmed !== false && isMe(p.from)) {
      logActivity({ id: `conf:${p.id}`, kind: 'payment', tier: 'involves', target, text: `${p.to} confirmed your ${fmt(p.amount, g.currency)} payment in ${g.name}`, title: `${p.to} confirmed your payment`, sub: g.name, who: p.to, amount: p.amount, currency: g.currency });
    }
  }
}

// Remote wins for every row the server has heard about, except the ones this device still has
// queued — see keepPending in src/lib/outbox.ts for why that exception is the whole point.
export async function pullRemoteStateAndReplace(userId: string) {
  // Everything queued goes up before we read back down, so the pull sees this device's own writes
  // instead of racing them. Writes that still don't land are protected by keepPending below.
  await flushOutbox();
  const dirty = pendingRows(useSyncStore.getState().entries.filter((e) => e.uid === userId));
  // trips/homes/split_records/*_payments are intentionally NOT filtered by user_id here — RLS
  // already returns the union of rows this account owns plus rows it has joined via a share code
  // (see is_trip_member/is_home_member in supabase/migrations/0004_join_codes_and_sharing.sql),
  // and re-adding a client-side owner filter would silently hide joined trips/homes/bills.
  const [trips, homes, friends, history, tripPayments, homePayments, profileRes] = await Promise.all([
    supabase.from('trips').select('*'),
    supabase.from('homes').select('*'),
    supabase.from('friends').select('*').eq('user_id', userId),
    supabase.from('split_records').select('*'),
    supabase.from('trip_payments').select('*'),
    supabase.from('home_payments').select('*'),
    supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),
  ]);

  // A trip photo still waiting to upload (or picked while signed out) survives the pull from this device.
  const localTripPhotos = new Map(useSplitStore.getState().trips.map((t) => [t.id, t.photoUri]));
  const mappedTrips: Trip[] = (trips.data ?? []).map((t) => ({
    id: t.id, name: t.name, emoji: t.emoji, startDate: t.start_date, endDate: t.end_date ?? undefined,
    createdAt: t.created_at, people: t.people ?? undefined, status: t.status ?? undefined,
    currency: t.currency ?? undefined, currencies: t.currencies ?? undefined,
    budget: t.budget ?? undefined, groupBudget: t.group_budget ?? undefined,
    joinCode: t.join_code ?? undefined, personLinks: t.person_links ?? undefined, ownerId: t.user_id ?? undefined,
    shareToken: t.share_token ?? undefined,
    kind: t.kind ?? undefined, defaultSplit: t.default_split ?? undefined, households: t.households ?? undefined, rat: t.rat ?? undefined,
    photoUri: t.photo_url ?? (isUploadedUrl(localTripPhotos.get(t.id)) ? undefined : localTripPhotos.get(t.id)),
  }));
  const localHomePhotos = new Map(useSplitStore.getState().homes.map((h) => [h.id, h.photoUri]));
  const mappedHomes: Home[] = (homes.data ?? []).map((h) => ({
    id: h.id, name: h.name, emoji: h.emoji, members: h.members ?? [], createdAt: h.created_at,
    endDate: h.end_date ?? undefined, currency: h.currency ?? undefined, status: h.status ?? undefined,
    joinCode: h.join_code ?? undefined, personLinks: h.person_links ?? undefined, ownerId: h.user_id ?? undefined,
    shareToken: h.share_token ?? undefined,
    kind: h.kind ?? undefined, budget: h.budget ?? undefined, groupBudget: h.group_budget ?? undefined,
    defaultSplit: h.default_split ?? undefined, households: h.households ?? undefined, rat: h.rat ?? undefined,
    photoUri: h.photo_url ?? (isUploadedUrl(localHomePhotos.get(h.id)) ? undefined : localHomePhotos.get(h.id)),
  }));
  const mappedFriends: Person[] = (friends.data ?? []).map((f) => ({ id: f.id, name: f.name, userId: f.linked_user_id ?? undefined, nickname: f.nickname ?? undefined }));
  // This device's own copies of receipt photos are local-only and survive the pull from here.
  const localImages = new Map(useSplitStore.getState().history.map((r) => [r.id, r.imageUri]));
  const mappedHistory: SplitRecord[] = (history.data ?? []).map((r) => ({
    id: r.id, date: r.date, restaurantName: r.restaurant_name ?? undefined, receiptDate: r.receipt_date ?? undefined,
    receiptEndDate: r.receipt_end_date || undefined,
    total: r.total, people: r.people ?? [], itemCount: r.item_count,
    items: (r.items ?? undefined) as ReceiptItem[] | undefined,
    fullPeople: (r.full_people ?? undefined) as Person[] | undefined,
    extraCharges: (r.extra_charges ?? undefined) as ExtraCharge[] | undefined,
    tax: r.tax ?? undefined, tip: r.tip ?? undefined,
    // This device's own copy of the photo is local state the server knows nothing about, so it
    // has to survive a pull; the uploaded copy is what the server has to say about it.
    imageUri: localImages.get(r.id), imageUrl: r.image_url ?? undefined,
    paidById: r.paid_by_id ?? undefined, paidByName: r.paid_by_name ?? undefined,
    tripId: r.trip_id ?? undefined, homeId: r.home_id ?? undefined,
    personAmounts: (r.person_amounts ?? undefined) as { name: string; amount: number }[] | undefined,
    coveredPeople: r.covered_people?.length ? r.covered_people : undefined,
    coveredBy: r.covered_by?.length ? r.covered_by : undefined,
    expenseCategory: r.expense_category ?? undefined, status: r.status ?? undefined, currency: r.currency ?? undefined,
    payers: (r.payers ?? undefined) as Payer[] | undefined,
    paymentStatuses: (r.payment_statuses ?? undefined) as PaymentStatus[] | undefined,
    source: (r.source ?? undefined) as 'manual' | 'scan' | undefined,
    joinCode: r.join_code ?? undefined, ownerId: r.user_id ?? undefined,
    revisions: (r.revisions ?? undefined) as Revision[] | undefined,
    disputes: r.disputes?.length ? (r.disputes as Dispute[]) : undefined,
    shareToken: r.share_token ?? undefined,
  }));
  const mappedTripPayments: (SettlePayment & { tripId: string })[] = (tripPayments.data ?? []).map((p) => ({
    id: p.id, tripId: p.trip_id, from: p.from_name, to: p.to_name, amount: p.amount, date: p.date,
    recordedBy: p.recorded_by ?? undefined, confirmed: p.confirmed ?? undefined,
    method: (p.method ?? undefined) as PaymentMethod | undefined, viaLink: p.via_link || undefined,
  }));
  const mappedHomePayments: (SettlePayment & { homeId: string })[] = (homePayments.data ?? []).map((p) => ({
    id: p.id, homeId: p.home_id, from: p.from_name, to: p.to_name, amount: p.amount, date: p.date,
    recordedBy: p.recorded_by ?? undefined, confirmed: p.confirmed ?? undefined,
    method: (p.method ?? undefined) as PaymentMethod | undefined, viaLink: p.via_link || undefined,
  }));

  // An empty device is a first sign-in, not news, so it logs nothing.
  const before = useSplitStore.getState();
  const hadData = before.trips.length + before.homes.length + before.history.length > 0;

  useSplitStore.setState({
    trips: keepPending('trips', mappedTrips, before.trips, dirty),
    homes: keepPending('homes', mappedHomes, before.homes, dirty),
    friends: keepPending('friends', mappedFriends, before.friends, dirty),
    history: keepPending('split_records', mappedHistory, before.history, dirty),
    tripPayments: keepPending('trip_payments', mappedTripPayments, before.tripPayments, dirty),
    homePayments: keepPending('home_payments', mappedHomePayments, before.homePayments, dirty),
    ...(profileRes.data && {
      defaultCurrency: profileRes.data.default_currency ?? 'USD',
      expenseCategories: profileRes.data.expense_categories ?? useSplitStore.getState().expenseCategories,
      homeExpenseCategories: profileRes.data.home_expense_categories ?? useSplitStore.getState().homeExpenseCategories,
      itemCategories: profileRes.data.item_categories ?? useSplitStore.getState().itemCategories,
    }),
  });

  markPulled();

  if (hadData) {
    const myName = profileRes.data?.display_name ?? (await getStorageItem(PROFILE_USERNAME_KEY)) ?? '';
    logOthersActivity(before, useSplitStore.getState(), userId, myName);
  }

  if (profileRes.data?.display_name) await setStorageItem(PROFILE_USERNAME_KEY, profileRes.data.display_name);
  if (profileRes.data?.username) await setStorageItem(PROFILE_HANDLE_KEY, profileRes.data.username);
  if (profileRes.data?.photo_url) await setStorageItem(PROFILE_PHOTO_KEY, profileRes.data.photo_url);
  if (profileRes.data) {
    await reconcilePayMethods(profileRes.data);
    // Notification choices follow the account onto every phone — unless a change made here is still queued.
    const profilePending = useSyncStore.getState().entries.some((e) => e.uid === userId && e.key === 'update:profiles');
    if (!profilePending) {
      if (typeof profileRes.data.notify_invites === 'boolean') await setStorageItem(NOTIFY_INVITES_KEY, profileRes.data.notify_invites ? '1' : '0');
      if (typeof profileRes.data.notify_scan === 'boolean') await setStorageItem(NOTIFY_SCAN_KEY, profileRes.data.notify_scan ? '1' : '0');
      if (typeof profileRes.data.notify_nudges === 'boolean') await setStorageItem(NOTIFY_NUDGES_KEY, profileRes.data.notify_nudges ? '1' : '0');
      if (typeof profileRes.data.auto_remind === 'boolean') await setStorageItem(AUTO_REMIND_KEY, profileRes.data.auto_remind ? '1' : '0');
      if (typeof profileRes.data.auto_remind_me === 'boolean') await setStorageItem(AUTO_REMIND_ME_KEY, profileRes.data.auto_remind_me ? '1' : '0');
    }
  }

  await pullReminders();
  await pullAutoNudges();

  // Trips/homes/bills from before your own name was linked automatically get linked now.
  useSplitStore.getState().linkSelfEverywhere();

  // Everyone linked on a trip/home/bill or in the rat list, so their photos show in place of initials — and so they
  // go by the name their account set, not one typed before they linked.
  const linkedIds = [
    ...mappedTrips.flatMap((t) => Object.values(t.personLinks ?? {})),
    ...mappedHomes.flatMap((h) => Object.values(h.personLinks ?? {})),
    ...mappedFriends.flatMap((f) => (f.userId ? [f.userId] : [])),
    ...mappedHistory.flatMap((r) => (r.fullPeople ?? []).flatMap((p) => (p.userId ? [p.userId] : []))),
  ];
  refreshAccountPhotos(linkedIds);
  await refreshAccountNames(linkedIds);
}

// A pull used to happen only on an auth state change, which in practice meant a cold start after a
// token refresh — so a housemate's expense could take days to appear. The triggers below (coming
// back to the app, opening a group, a realtime event) can all fire within a moment of each other,
// so they share one throttled entry point and only ever run one pull at a time.
const PULL_THROTTLE_MS = 15_000;
let lastPullStartedAt = 0;
let pullInFlight: Promise<void> | null = null;

/** Reads the server again, unless one just ran. Resolves when local state is up to date. */
export function refreshFromServer({ force = false } = {}): Promise<void> {
  const uid = syncUserId;
  if (!uid) return Promise.resolve();
  if (pullInFlight) return pullInFlight;
  if (!force && Date.now() - lastPullStartedAt < PULL_THROTTLE_MS) return Promise.resolve();
  lastPullStartedAt = Date.now();
  pullInFlight = pullRemoteStateAndReplace(uid)
    .catch((e) => console.warn('[authSync]', errorMessage(e, String(e))))
    .finally(() => {
      pullInFlight = null;
      // Any receipt photo still sitting on this device only goes up now. This is the retry for a
      // scan that couldn't upload at the time, and the one-off backfill for bills scanned before
      // photos were uploaded at all. It does nothing when there's nothing pending.
      void uploadPendingReceiptPhotos();
    });
  return pullInFlight;
}

let channel: RealtimeChannel | null = null;
let channelUid: string | null = null;
let realtimeTimer: ReturnType<typeof setTimeout> | null = null;

// One channel covering every table a group shares. RLS applies to these events exactly as it does
// to a select (see is_trip_member/is_home_member in migration 0004), so an account only ever hears
// about rows it can already read. Each event schedules a pull rather than patching state from the
// payload: the payload is a raw row, and turning rows into app state — plus the activity log that
// comes off the difference — already lives in the pull. Changes arrive in bursts (an expense and
// its payment rows), so they're coalesced into one.
//
// This needs the tables in the supabase_realtime publication (migration 0017). Without it the
// events simply never arrive and the foreground/focus pulls below still cover everything; live
// updates are the accelerator here, not the mechanism.
function subscribeRealtime(uid: string) {
  // Already listening as this account (a token refresh re-fires the auth callback). A different
  // account means the old channel is listening with the wrong access — drop it and open a new one.
  if (channel && channelUid === uid) return;
  if (channel) unsubscribeRealtime();
  const bump = () => {
    if (realtimeTimer) clearTimeout(realtimeTimer);
    realtimeTimer = setTimeout(() => { void refreshFromServer({ force: true }); }, 500);
  };
  const ch = supabase.channel(`sync:${uid}`);
  for (const table of ['trips', 'homes', 'split_records', 'trip_payments', 'home_payments', 'auto_nudges']) {
    ch.on('postgres_changes', { event: '*', schema: 'public', table }, bump);
  }
  channel = ch;
  channelUid = uid;
  ch.subscribe();
}

function unsubscribeRealtime() {
  if (realtimeTimer) { clearTimeout(realtimeTimer); realtimeTimer = null; }
  if (!channel) return;
  void supabase.removeChannel(channel);
  channel = null;
  channelUid = null;
}

// Call once from the root layout; the returned function tears down everything it started.
// Additive: guest/signed-out mode never touches the network — `setSyncUserId(null)` makes every
// syncX() call in src/lib/sync.ts a synchronous no-op.
export function bootstrapAuthSync(): () => void {
  getStorageItem(PROFILE_USERNAME_KEY).then(setSyncUserName).catch(() => {});
  const auth = supabase.auth.onAuthStateChange((_event, session) => {
    setSyncUserId(session?.user.id ?? null);
    if (!session) { unsubscribeRealtime(); return; }

    subscribeRealtime(session.user.id);
    void refreshFromServer({ force: true });
  });

  // Coming back to the app is when a stale balance is most likely to be read, so it's also when
  // anything queued goes out and the server is read again.
  //
  // Forced, unlike a screen-focus pull: returning to the app happens at human pace, and the
  // throttle would otherwise hide a change a housemate made while you were away for ten seconds.
  // Concurrent pulls still collapse into one via pullInFlight.
  const foreground = AppState.addEventListener('change', (state) => {
    if (state !== 'active' || !syncUserId) return;
    void flushOutbox();
    void refreshFromServer({ force: true });
  });

  // There's no reconnect event to listen for without a netinfo dependency, so a queue that still
  // has something in it is simply retried on a timer while the app is open — per-entry backoff
  // still decides which entries are actually due. This is what gets a write out after a passing
  // signal drop, without waiting for a background/foreground cycle.
  const retryTimer = setInterval(() => {
    if (syncUserId && useSyncStore.getState().entries.length > 0) void flushOutbox();
  }, 30_000);

  return () => {
    auth.data.subscription.unsubscribe();
    foreground.remove();
    clearInterval(retryTimer);
    unsubscribeRealtime();
  };
}
