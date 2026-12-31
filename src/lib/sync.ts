import { enqueue, flushOutbox, type Mutation } from '@/lib/outbox';
import { supabase } from '@/lib/supabase';
import { syncUserId } from '@/lib/syncSession';
import type { Home, SettlePayment, SplitRecord, Trip } from '@/types';

// Background sync to Supabase. Local Zustand/AsyncStorage state (written by the store's `set()`
// calls) still updates first, so nothing in the UI waits on the network — but these calls are no
// longer fire-and-forget. Each one is queued in the outbox (src/lib/outbox.ts), retried with
// backoff until the server acknowledges it, and shown as pending (or failed, after the attempt
// cap) wherever the row appears, instead of a dropped write being lost in a console warning.
//
// Signed out, every syncX() below is a no-op with zero network activity and nothing queued.

export { setSyncUserId, setSyncUserName, syncUserId, syncUserName } from '@/lib/syncSession';

// `row` is the `table:id` whose pending state the UI reads, and which the pull protects from being
// overwritten by the server's older copy. Null when a write spans rows (e.g. reopening a pair's
// settle-up), which is why those are flushed before a pull rather than merged around it.
function queue(key: string, row: string | null, build: (uid: string) => Mutation) {
  const uid = syncUserId;
  if (!uid) return;
  enqueue({ key, uid, row, mutation: build(uid) });
  void flushOutbox();
}

export const isUploadedUrl = (uri?: string | null): uri is string => !!uri && /^https?:\/\//.test(uri);

// -- Trips ------------------------------------------------------------------

export function syncUpsertTrip(trip: Trip) {
  queue(`upsert:trips:${trip.id}`, `trips:${trip.id}`, (user_id) => ({
    kind: 'upsert', table: 'trips',
    row: {
      id: trip.id, user_id, name: trip.name, emoji: trip.emoji,
      start_date: trip.startDate, end_date: trip.endDate, created_at: trip.createdAt,
      people: trip.people, status: trip.status, currency: trip.currency, currencies: trip.currencies,
      budget: trip.budget, group_budget: trip.groupBudget, join_code: trip.joinCode,
      // Migration 0039: what kind of group it is, and how a new expense is split.
      kind: trip.kind ?? null, default_split: trip.defaultSplit ?? null,
      // Migration 0041: rats who share money and settle up as one.
      households: trip.households ?? null,
      // Migration 0043: the rat picked for its picture.
      ...(trip.rat && { rat: trip.rat }),
      // The share token is never sent — it's set by set_share_link.
      // Only once someone's linked, so trips without links don't depend on migration 0012's column.
      ...(trip.personLinks && Object.keys(trip.personLinks).length > 0 && { person_links: trip.personLinks }),
      // Only once a photo's uploaded or removed, so trips without one don't depend on migration 0013's
      // column — and never a device-local file: URI, which nobody else could load.
      ...((trip.photoUri === null || isUploadedUrl(trip.photoUri)) && { photo_url: trip.photoUri }),
    },
  }));
}
export function syncDeleteTrip(id: string) {
  queue(`delete:trips:${id}`, `trips:${id}`, () => ({ kind: 'delete', table: 'trips', match: { id } }));
}

// -- Homes --------------------------------------------------------------------

export function syncUpsertHome(home: Home) {
  queue(`upsert:homes:${home.id}`, `homes:${home.id}`, (user_id) => ({
    kind: 'upsert', table: 'homes',
    row: {
      id: home.id, user_id, name: home.name, emoji: home.emoji, members: home.members,
      created_at: home.createdAt, end_date: home.endDate, currency: home.currency, status: home.status,
      join_code: home.joinCode,
      // Migration 0039.
      kind: home.kind ?? null, budget: home.budget ?? null, group_budget: home.groupBudget ?? null,
      default_split: home.defaultSplit ?? null, households: home.households ?? null,
      // Migration 0042.
      ...(home.rat && { rat: home.rat }),
      ...(home.personLinks && Object.keys(home.personLinks).length > 0 && { person_links: home.personLinks }),
      // As for trips: only an uploaded or removed photo, never a device-local file: URI.
      ...((home.photoUri === null || isUploadedUrl(home.photoUri)) && { photo_url: home.photoUri }),
    },
  }));
}
export function syncDeleteHome(id: string) {
  queue(`delete:homes:${id}`, `homes:${id}`, () => ({ kind: 'delete', table: 'homes', match: { id } }));
}

// -- Friends ----------------------------------------------------------------------

export function syncUpsertFriend(friend: { id: string; name: string; userId?: string; nickname?: string }) {
  queue(`upsert:friends:${friend.id}`, `friends:${friend.id}`, (user_id) => ({
    kind: 'upsert', table: 'friends',
    row: {
      id: friend.id, user_id, name: friend.name, nickname: friend.nickname ?? null,
      ...(friend.userId && { linked_user_id: friend.userId }),
    },
  }));
}
export function syncDeleteFriend(id: string) {
  queue(`delete:friends:${id}`, `friends:${id}`, () => ({ kind: 'delete', table: 'friends', match: { id } }));
}

// -- Split records (tabs / trip expenses / home expenses — one shared shape) ------

export function syncUpsertSplitRecord(r: SplitRecord) {
  queue(`upsert:split_records:${r.id}`, `split_records:${r.id}`, (user_id) => ({
    kind: 'upsert', table: 'split_records',
    row: {
      id: r.id, user_id, date: r.date, restaurant_name: r.restaurantName, receipt_date: r.receiptDate,
      total: r.total, people: r.people, item_count: r.itemCount, items: r.items ?? null,
      full_people: r.fullPeople ?? null, extra_charges: r.extraCharges ?? null, tax: r.tax, tip: r.tip,
      // `imageUri` is this device's own copy of the photo — a file:// path or a whole data: URI —
      // and is deliberately NOT sent: it used to be, which handed every other device a path that
      // resolved to nothing. The shared copy is image_url, uploaded to Storage by
      // src/lib/receiptPhotos.ts.
      image_url: r.imageUrl ?? null, paid_by_id: r.paidById, paid_by_name: r.paidByName,
      // null, not undefined, so unlinking a bill from its trip/home clears the column remotely too.
      trip_id: r.tripId ?? null, home_id: r.homeId ?? null, person_amounts: r.personAmounts ?? null,
      // null, not undefined, so taking a category off an expense clears it remotely too.
      expense_category: r.expenseCategory ?? null, status: r.status, currency: r.currency,
      payers: r.payers ?? null, payment_statuses: r.paymentStatuses ?? null, source: r.source,
      join_code: r.joinCode,
      // Only sent once set, so rows without a range don't depend on migration 0009's column.
      ...(r.receiptEndDate !== undefined && { receipt_end_date: r.receiptEndDate }),
      // Gift split (migration 0010) — sent whenever set, including empty, so removing a gift clears it.
      ...(r.coveredPeople !== undefined && { covered_people: r.coveredPeople, covered_by: r.coveredBy ?? [] }),
      // Edit history and "I didn't have this" flags (migration 0035) — only once there are any, and an
      // empty list once the last flag is cleared, so clearing it reaches everyone.
      ...(r.revisions !== undefined && { revisions: r.revisions }),
      ...(r.disputes !== undefined && { disputes: r.disputes }),
    },
  }));
}
export function syncDeleteSplitRecord(id: string) {
  queue(`delete:split_records:${id}`, `split_records:${id}`, () => ({ kind: 'delete', table: 'split_records', match: { id } }));
}

// -- Trip / home payments ("mark as paid" settle-up entries) ----------------------

// Removing one pair's payments (reopen) or one payment by id (confirm / not received) reaches
// rows any trip/home member recorded — RLS limits deletes to members — otherwise someone else's
// "paid" comes back on the next pull. Clearing a whole trip/home only takes this account's own rows.

export function syncUpsertTripPayment(p: SettlePayment & { tripId: string }) {
  queue(`upsert:trip_payments:${p.id}`, `trip_payments:${p.id}`, (user_id) => ({
    kind: 'upsert', table: 'trip_payments',
    row: {
      id: p.id, user_id, trip_id: p.tripId, from_name: p.from, to_name: p.to, amount: p.amount, date: p.date,
      recorded_by: p.recordedBy ?? null, confirmed: p.confirmed ?? true,
      // Cash / another way / let go (migration 0035); unset is paid through an app.
      ...(p.method && { method: p.method }),
    },
  }));
}
export function syncConfirmTripPayment(id: string) {
  queue(`update:trip_payments:${id}`, `trip_payments:${id}`, () => ({
    kind: 'update', table: 'trip_payments', patch: { confirmed: true }, match: { id },
  }));
}
export function syncUpdateTripPaymentAmount(id: string, amount: number) {
  queue(`update:trip_payments:${id}`, `trip_payments:${id}`, () => ({
    kind: 'update', table: 'trip_payments', patch: { amount }, match: { id },
  }));
}
export function syncDeleteTripPaymentsFor(tripId: string, from?: string, to?: string) {
  queue(`delete:trip_payments:for:${tripId}:${from ?? '*'}:${to ?? '*'}`, null, (user_id) => ({
    kind: 'delete', table: 'trip_payments',
    match: {
      trip_id: tripId,
      ...(from === undefined && { user_id }),
      ...(from !== undefined && { from_name: from }),
      ...(to !== undefined && { to_name: to }),
    },
  }));
}

export function syncDeleteTripPaymentsById(ids: string[]) {
  if (ids.length === 0) return;
  queue(`delete:trip_payments:ids:${ids.join(',')}`, null, () => ({
    kind: 'delete', table: 'trip_payments', match: {}, inIds: ids,
  }));
}

export function syncUpsertHomePayment(p: SettlePayment & { homeId: string }) {
  queue(`upsert:home_payments:${p.id}`, `home_payments:${p.id}`, (user_id) => ({
    kind: 'upsert', table: 'home_payments',
    row: {
      id: p.id, user_id, home_id: p.homeId, from_name: p.from, to_name: p.to, amount: p.amount, date: p.date,
      recorded_by: p.recordedBy ?? null, confirmed: p.confirmed ?? true,
      // Cash / another way / let go (migration 0035); unset is paid through an app.
      ...(p.method && { method: p.method }),
    },
  }));
}
export function syncConfirmHomePayment(id: string) {
  queue(`update:home_payments:${id}`, `home_payments:${id}`, () => ({
    kind: 'update', table: 'home_payments', patch: { confirmed: true }, match: { id },
  }));
}
export function syncUpdateHomePaymentAmount(id: string, amount: number) {
  queue(`update:home_payments:${id}`, `home_payments:${id}`, () => ({
    kind: 'update', table: 'home_payments', patch: { amount }, match: { id },
  }));
}
export function syncDeleteHomePaymentsFor(homeId: string, from?: string, to?: string) {
  queue(`delete:home_payments:for:${homeId}:${from ?? '*'}:${to ?? '*'}`, null, (user_id) => ({
    kind: 'delete', table: 'home_payments',
    match: {
      home_id: homeId,
      ...(from === undefined && { user_id }),
      ...(from !== undefined && { from_name: from }),
      ...(to !== undefined && { to_name: to }),
    },
  }));
}

export function syncDeleteHomePaymentsById(ids: string[]) {
  if (ids.length === 0) return;
  queue(`delete:home_payments:ids:${ids.join(',')}`, null, () => ({
    kind: 'delete', table: 'home_payments', match: {}, inIds: ids,
  }));
}

// -- Profile: category lists + default currency (one row per user, not per item) --

export function syncProfileCategories(patch: Partial<{
  expenseCategories: string[]; homeExpenseCategories: string[]; itemCategories: string[]; defaultCurrency: string;
}>) {
  queue('update:profiles', null, (user_id) => ({
    kind: 'update', table: 'profiles', match: { id: user_id },
    patch: {
      ...(patch.expenseCategories && { expense_categories: patch.expenseCategories }),
      ...(patch.homeExpenseCategories && { home_expense_categories: patch.homeExpenseCategories }),
      ...(patch.itemCategories && { item_categories: patch.itemCategories }),
      ...(patch.defaultCurrency && { default_currency: patch.defaultCurrency }),
    },
  }));
}

// -- Profile: display name / photo (today raw AsyncStorage keys, not store state) --

export function syncProfileIdentity(patch: Partial<{ displayName: string; photoUrl: string | null }>) {
  // Same key as syncProfileCategories: one row, so the two patches merge into one write.
  queue('update:profiles', null, (user_id) => ({
    kind: 'update', table: 'profiles', match: { id: user_id },
    patch: {
      ...(patch.displayName !== undefined && { display_name: patch.displayName }),
      ...(patch.photoUrl !== undefined && { photo_url: patch.photoUrl }),
    },
  }));
}

// -- Profile: which notifications this account gets --

export function syncNotifyPrefs(patch: Partial<{ invites: boolean; scan: boolean; nudges: boolean; autoRemind: boolean; autoRemindMe: boolean }>) {
  queue('update:profiles', null, (user_id) => ({
    kind: 'update', table: 'profiles', match: { id: user_id },
    patch: {
      ...(patch.invites !== undefined && { notify_invites: patch.invites }),
      ...(patch.scan !== undefined && { notify_scan: patch.scan }),
      ...(patch.nudges !== undefined && { notify_nudges: patch.nudges }),
      ...(patch.autoRemind !== undefined && { auto_remind: patch.autoRemind }),
      ...(patch.autoRemindMe !== undefined && { auto_remind_me: patch.autoRemindMe }),
    },
  }));
}

// -- Profile: how this account likes to be paid --

export function syncProfilePayMethods(payHandles: Record<string, string>, defaultPayApp: string | null) {
  // Others read these only through account_pay_methods, which leaves out an account with no preferred
  // app: with none starred, the first app with a handle stands in, as it does on this device (pickMethod).
  const has = (app?: string | null): app is string => !!app && !!payHandles[app]?.trim();
  const preferred = has(defaultPayApp) ? defaultPayApp : Object.keys(payHandles).find(has) ?? null;
  queue('update:profiles', null, (user_id) => ({
    kind: 'update', table: 'profiles', match: { id: user_id },
    patch: { pay_handles: payHandles, default_pay_app: preferred },
  }));
}

// -- View-only web links (migration 0035) -------------------------------------------

// Not queued, like joining: the caller needs the token back to show the link.
/** Turns a trip/home/bill's view-only link on (its token) or off (null). Throws when it can't. */
export async function setShareLink(kind: 'trip' | 'home' | 'bill', id: string, on: boolean): Promise<string | null> {
  const { data, error } = await supabase.rpc('set_share_link', { p_kind: kind, p_id: id, p_on: on });
  if (error) throw error;
  return (data as string | null) ?? null;
}

/** The web page a share token opens. */
export const shareLinkUrl = (token: string) => `https://lauramooo.github.io/tabrat/view?t=${encodeURIComponent(token)}`;

// -- Join by code (trip/home/bill share codes) -------------------------------------

// Not queued: this is a request whose answer the caller needs now, not a write to replay later.
/** What a code opens, without joining it (migration 0025): so the app can ask first. */
export type JoinPreview = {
  kind: 'trip' | 'home' | 'bill'; name: string; ownerName: string | null; alreadyMember: boolean;
  /** Enough to draw its card: who's on it, its total (a home's is this month's), its dates, its photo. */
  people: string[]; total: number; currency?: string;
  startDate?: string; endDate?: string; photoUri?: string; billDate?: string; receiptDate?: string;
};
export async function previewByCode(code: string): Promise<JoinPreview> {
  const { data, error } = await supabase.rpc('preview_join_code', { code });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new Error('Invalid tab code');
  return {
    kind: row.kind, name: row.name ?? '', ownerName: row.owner_name ?? null, alreadyMember: !!row.already_member,
    people: row.people ?? [], total: Number(row.total ?? 0), currency: row.currency ?? undefined,
    startDate: row.start_date ?? undefined, endDate: row.end_date ?? undefined, photoUri: row.photo_url ?? undefined,
    billDate: row.bill_date ?? undefined, receiptDate: row.receipt_date ?? undefined,
  };
}

export async function joinByCode(code: string): Promise<{ kind: 'trip' | 'home' | 'bill'; itemId: string }> {
  const { data, error } = await supabase.rpc('join_by_code', { code });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new Error('Invalid tab code');
  return { kind: row.kind, itemId: row.item_id };
}
