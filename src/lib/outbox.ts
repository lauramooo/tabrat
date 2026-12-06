import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { supabase } from '@/lib/supabase';
import { syncUserId } from '@/lib/syncSession';
import { errorMessage } from '@/utils/errors';

// A durable queue of writes that haven't been acknowledged by the server yet.
//
// Before this, src/lib/sync.ts fired each write and logged the outcome to the console — so a write
// that failed (one bar of signal, a token mid-refresh, a 500) was lost silently and permanently,
// while the device went on showing the change as though it had saved. Two phones in the same house
// could then hold different, equally confident balances with nothing anywhere saying so.
//
// Now every write is queued declaratively (a plain object, so it survives a reload), retried with
// backoff until the server takes it, and reported as pending or failed in the UI until then. The
// local store is still written first, so nothing in the app waits on the network.
//
// Mutations are described rather than closed over, because a closure can't be persisted. Each one
// is keyed so repeat writes to the same row collapse to the newest, and every write is idempotent
// on its row id — which is what makes retrying one safe.

export type Match = Record<string, string | number | boolean>;

export type Mutation =
  | { kind: 'upsert'; table: string; row: Record<string, unknown> }
  | { kind: 'update'; table: string; patch: Record<string, unknown>; match: Match }
  | { kind: 'delete'; table: string; match: Match; inIds?: string[] };

export type OutboxEntry = {
  /** Collapses repeat writes to the same row onto one entry: the newest payload wins. */
  key: string;
  /**
   * Bumped every time this entry's payload is replaced. A send reads the entry, then awaits the
   * network — during which an edit can collapse a newer payload onto the same key. Without this,
   * the send's success would clear the key and the newer payload would never go, leaving the
   * server on the older value with nothing queued to say so.
   */
  rev: number;
  /** The account that queued it. Never sent as anyone else — see drain(). */
  uid: string;
  /** `table:rowId`, so one row's failure holds back only that row. Null when it spans many rows. */
  row: string | null;
  mutation: Mutation;
  queuedAt: number;
  attempts: number;
  /** Set once the attempt cap is hit: stops retrying and surfaces in the UI as failed. */
  failed?: boolean;
  lastError?: string;
};

export type RowIntent = 'write' | 'delete';
export type RowSyncStatus = 'synced' | 'pending' | 'failed';

const MAX_ATTEMPTS = 6;
// 2s, 8s, 18s, 32s, 50s, then given up on and marked failed for the user to retry.
const backoffMs = (attempts: number) => Math.min(60_000, 2_000 * attempts * attempts);

type SyncState = {
  entries: OutboxEntry[];
  /** When a pull last replaced local state, so a stale figure can say how stale it is. */
  lastPulledAt: number | null;
};

// Deliberately its own persisted store rather than fields on useSplitStore: this is sync
// bookkeeping, not app state, it must not be wiped by a pull (which replaces the store wholesale),
// and everything in it is saved — unlike the main store's explicit partialize allow-list.
export const useSyncStore = create<SyncState>()(
  persist((): SyncState => ({ entries: [], lastPulledAt: null }), {
    name: 'split-outbox',
    storage: createJSONStorage(() => AsyncStorage),
  }),
);

let revCounter = 0;

/** Queues a write, collapsing it onto any earlier unsent write of the same row. */
export function enqueue(entry: Omit<OutboxEntry, 'queuedAt' | 'attempts' | 'rev'>) {
  const rev = ++revCounter;
  useSyncStore.setState((s) => {
    let entries = s.entries;

    // Deleting a row makes an unsent write to it pointless — but the delete itself is still
    // queued, since an earlier write to that row may already have landed. Deleting a row that
    // was never created is a harmless no-op server-side.
    if (entry.mutation.kind === 'delete' && entry.row) {
      entries = entries.filter((e) => !(e.row === entry.row && e.mutation.kind !== 'delete'));
    }

    const at = entries.findIndex((e) => e.key === entry.key && e.uid === entry.uid);
    if (at === -1) return { entries: [...entries, { ...entry, rev, queuedAt: Date.now(), attempts: 0 }] };

    const prev = entries[at];
    // An update's columns accumulate (confirming a payment, then editing its amount, are two
    // writes to one row); an upsert or a delete simply supersedes whatever was queued.
    const mutation = entry.mutation.kind === 'update' && prev.mutation.kind === 'update'
      ? { ...entry.mutation, patch: { ...prev.mutation.patch, ...entry.mutation.patch } }
      : entry.mutation;

    const next = [...entries];
    // Attempts restart: a row that was given up on gets a fresh run once it's edited again.
    next[at] = { ...prev, mutation, rev, queuedAt: Date.now(), attempts: 0, failed: false, lastError: undefined };
    return { entries: next };
  });
  retryAt.delete(entry.key);
}

/** Row keys (`table:id`) with an unsent write, and what that write would do. */
export function pendingRows(entries: OutboxEntry[]): Map<string, RowIntent> {
  const rows = new Map<string, RowIntent>();
  for (const e of entries) {
    if (!e.row) continue;
    rows.set(e.row, e.mutation.kind === 'delete' ? 'delete' : 'write');
  }
  return rows;
}

/**
 * How a pull has to treat a collection: remote wins for every row the server has heard about, but
 * a row with a write still queued is kept as this device has it, and a row queued for deletion is
 * dropped even if the server still lists it.
 *
 * Without this, "remote wins" deletes changes that simply hadn't been uploaded yet: an expense
 * added on a bad connection would show on your phone, never reach anyone else, and then vanish
 * from your phone too on the next pull — after you'd already settled up against it.
 *
 * Rows with nothing queued are still replaced wholesale, which is what the local snapshot needs:
 * it's a single slot shared by whichever account last used the device, not scoped per user, so it
 * can't be trusted as a starting point.
 */
export function keepPending<T extends { id: string }>(
  table: string,
  remote: T[],
  local: T[],
  dirty: Map<string, RowIntent>,
): T[] {
  if (dirty.size === 0) return remote;
  const intentOf = (id: string) => dirty.get(`${table}:${id}`);
  // Anything queued is left out of the server's copy, then re-added from local if it's a write
  // rather than a delete. Queued rows land at the end; every screen sorts these lists itself.
  const kept = remote.filter((r) => intentOf(r.id) === undefined);
  for (const l of local) if (intentOf(l.id) === 'write') kept.push(l);
  return kept;
}

function build(m: Mutation): PromiseLike<{ error: unknown }> {
  const t = supabase.from(m.table);
  if (m.kind === 'upsert') return t.upsert(m.row);
  if (m.kind === 'update') return t.update(m.patch).match(m.match);
  const del = m.inIds ? t.delete().in('id', m.inIds) : t.delete();
  return Object.keys(m.match).length > 0 ? del.match(m.match) : del;
}

// supabase-js reports most failures as `{ error }`, but a transport-level problem can still throw
// (and an exception here would otherwise reject the whole drain and skip every later entry).
async function run(m: Mutation): Promise<{ error: unknown }> {
  try {
    return await build(m);
  } catch (e) {
    return { error: e };
  }
}

const retryAt = new Map<string, number>();
let tail: Promise<void> | null = null;

/**
 * Sends everything queued for the signed-in account, oldest first. Safe to call at any time and
 * from anywhere, and an empty queue costs nothing.
 *
 * Calls chain rather than share: a drain reads the queue once, so a write queued while one is in
 * flight would not be attempted by it. Chaining means the promise this returns always covers
 * everything queued at the moment of the call — which is what lets the pull await it and then
 * trust what's left as genuinely unsent.
 */
export function flushOutbox(): Promise<void> {
  // Runs after the one in flight whether that one resolved or threw, so a single bad drain can't
  // poison the chain — and the returned promise never rejects, since every caller treats a failed
  // flush as "still queued, try later" rather than as an error to handle.
  const run = () => drain().catch((e) => { console.warn('[outbox]', errorMessage(e, String(e))); });
  const next = (tail ?? Promise.resolve()).then(run, run);
  tail = next;
  void next.then(() => { if (tail === next) tail = null; });
  return next;
}

async function drain() {
  const uid = syncUserId;
  if (!uid) return;
  const queue = useSyncStore.getState().entries.filter((e) => e.uid === uid);
  if (queue.length === 0) return;

  const now = Date.now();
  // A row whose write hasn't landed holds back later writes to that same row, so an update can
  // never reach the server before the upsert that creates the row (which would match no rows and
  // quietly drop the patch). Every other row carries on — one bad entry can't stall the queue.
  const blocked = new Set<string>();
  // Keyed by `key:rev`, so an outcome is only ever applied to the exact payload it came from.
  const sent = new Set<string>();
  const failures = new Map<string, string>();

  for (const e of queue) {
    if (e.row && blocked.has(e.row)) continue;
    const waiting = e.failed || (retryAt.get(e.key) ?? 0) > now;
    if (waiting) { if (e.row) blocked.add(e.row); continue; }

    const { error } = await run(e.mutation);
    if (!error) { sent.add(`${e.key}:${e.rev}`); retryAt.delete(e.key); continue; }
    failures.set(`${e.key}:${e.rev}`, errorMessage(error, String(error)));
    if (e.row) blocked.add(e.row);
  }

  if (sent.size === 0 && failures.size === 0) return;
  useSyncStore.setState((s) => ({
    entries: s.entries.flatMap((e) => {
      // Superseded while this send was in flight: the newer payload still has to go, so the
      // outcome of the older one tells us nothing and the entry is left exactly as it is.
      const stamp = `${e.key}:${e.rev}`;
      if (sent.has(stamp)) return [];
      const message = failures.get(stamp);
      if (message === undefined) return [e];
      const attempts = e.attempts + 1;
      retryAt.set(e.key, Date.now() + backoffMs(attempts));
      return [{ ...e, attempts, lastError: message, failed: attempts >= MAX_ATTEMPTS }];
    }),
  }));
}

/** Clears the given-up flag so failed writes are tried again — what "try again" taps. */
export function retryFailed(): Promise<void> {
  retryAt.clear();
  useSyncStore.setState((s) => ({
    entries: s.entries.map((e) => (e.failed ? { ...e, failed: false, attempts: 0 } : e)),
  }));
  return flushOutbox();
}

/** Records that a pull just succeeded. */
export function markPulled() {
  useSyncStore.setState({ lastPulledAt: Date.now() });
}

/** Whether one row is waiting to reach the server, for the marker on its list row. */
export function useRowSyncStatus(table: string, id?: string): RowSyncStatus {
  return useSyncStore((s) => {
    if (!id || s.entries.length === 0) return 'synced';
    const row = `${table}:${id}`;
    let status: RowSyncStatus = 'synced';
    for (const e of s.entries) {
      if (e.row !== row) continue;
      if (e.failed) return 'failed';
      status = 'pending';
    }
    return status;
  });
}

/** How the whole queue is doing, for the notice above a set of figures. */
export function useSyncHealth() {
  const pending = useSyncStore((s) => s.entries.reduce((n, e) => n + (e.failed ? 0 : 1), 0));
  const failed = useSyncStore((s) => s.entries.reduce((n, e) => n + (e.failed ? 1 : 0), 0));
  const lastPulledAt = useSyncStore((s) => s.lastPulledAt);
  return { pending, failed, lastPulledAt };
}
