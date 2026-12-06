// The outbox: does a write actually reach the server, and is it still queued (and visible) when it
// doesn't? See src/lib/outbox.ts for why none of this used to be true.

import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { calls, resetSupabase, respondWith } from './stubs/supabase.mjs';
import { setSyncUserId } from '@/lib/syncSession';
import {
  enqueue, flushOutbox, keepPending, pendingRows, retryFailed, useSyncStore,
} from '@/lib/outbox';
import {
  syncConfirmTripPayment, syncDeleteSplitRecord, syncDeleteTripPaymentsFor, syncProfileCategories,
  syncProfileIdentity, syncUpdateTripPaymentAmount, syncUpsertSplitRecord,
} from '@/lib/sync';

const UID = 'user-1';
const entries = () => useSyncStore.getState().entries;
const record = (id, total) => ({ id, date: '2026-12-01', total, people: ['A', 'B'], itemCount: 2 });
const offline = () => respondWith(() => ({ error: { message: 'network request failed' } }));
const online = () => respondWith(() => ({ error: null }));

// The outbox keeps module state (the drain chain, per-entry backoff), so every test starts from a
// settled one: let the chain finish, empty the queue, then clear backoff via retryFailed.
beforeEach(async () => {
  online();
  await flushOutbox();
  useSyncStore.setState({ entries: [], lastPulledAt: null });
  await retryFailed();
  resetSupabase();
  setSyncUserId(UID);
});

describe('signed out', () => {
  it('queues nothing and makes no network call', async () => {
    setSyncUserId(null);
    syncUpsertSplitRecord(record('r1', 10));
    await flushOutbox();
    assert.equal(entries().length, 0);
    assert.equal(calls.length, 0);
  });
});

describe('a write is confirmed, not assumed', () => {
  it('clears from the queue once the server acknowledges it', async () => {
    syncUpsertSplitRecord(record('r1', 10));
    assert.equal(entries().length, 1, 'queued immediately, before the network');
    await flushOutbox();
    assert.equal(entries().length, 0, 'cleared only once acknowledged');
    assert.equal(calls[0].table, 'split_records');
    assert.equal(calls[0].payload.total, 10);
  });

  it('stays queued when the write fails — the old silent-loss case', async () => {
    offline();
    syncUpsertSplitRecord(record('r1', 10));
    await flushOutbox();
    assert.equal(entries().length, 1, 'still queued for retry');
    assert.equal(entries()[0].attempts, 1);
    assert.equal(entries()[0].failed, false, 'retrying, not given up on');
    assert.match(entries()[0].lastError, /internet connection/);
  });

  it('lands once the server comes back', async () => {
    offline();
    syncUpsertSplitRecord(record('r1', 10));
    await flushOutbox();
    assert.equal(entries().length, 1);

    online();
    syncUpsertSplitRecord(record('r1', 25)); // re-editing resets this row's backoff
    await flushOutbox();
    assert.equal(entries().length, 0, 'queue drained');
    assert.equal(calls.at(-1).payload.total, 25, 'the newest amount is what reached the server');
  });

  it('gives up after the attempt cap and says so, then retries on demand', async () => {
    respondWith(() => ({ error: { message: 'boom' } }));
    syncUpsertSplitRecord(record('r1', 10));
    await flushOutbox();
    for (let i = 0; i < 5; i++) await retryFailed(); // six attempts is the cap

    assert.equal(entries()[0].attempts, 6);
    assert.equal(entries()[0].failed, true, 'surfaces as failed rather than retrying forever');

    online();
    await retryFailed();
    assert.equal(entries().length, 0, '"try again" put it back in play');
  });
});

describe('repeat writes collapse', () => {
  it('sends one round trip for many edits to one row, newest wins', async () => {
    syncUpsertSplitRecord(record('r1', 10));
    syncUpsertSplitRecord(record('r1', 20));
    syncUpsertSplitRecord(record('r1', 30));
    assert.equal(entries().length, 1, 'one entry, not three');
    await flushOutbox();
    assert.equal(calls.length, 1);
    assert.equal(calls[0].payload.total, 30);
  });

  it('does not lose an edit made while an earlier send is in flight', async () => {
    // The send reads the entry, then awaits the network. An edit arriving in that window used to
    // be dropped: the in-flight success cleared the key and took the newer payload with it.
    let release;
    respondWith(() => new Promise((r) => { release = () => r({ error: null }); }));
    const firstFlush = flushOutbox();
    syncUpsertSplitRecord(record('r1', 10));
    void flushOutbox();
    await new Promise(setImmediate);

    syncUpsertSplitRecord(record('r1', 99)); // supersedes while the 10 is on the wire
    online();
    release?.();
    await firstFlush;
    await flushOutbox();

    assert.equal(entries().length, 0, 'queue drained');
    assert.equal(calls.at(-1).payload.total, 99, 'the server ended up on the newest value');
  });

  it('merges two updates to one payment instead of clobbering', async () => {
    offline();
    syncConfirmTripPayment('p1');
    syncUpdateTripPaymentAmount('p1', 42);
    assert.equal(entries().length, 1);
    assert.deepEqual(entries()[0].mutation.patch, { confirmed: true, amount: 42 });
  });

  it('drops an unsent write when the row is deleted, but still sends the delete', async () => {
    offline();
    syncUpsertSplitRecord(record('r1', 10));
    syncDeleteSplitRecord('r1');
    assert.equal(entries().length, 1, 'the upsert is gone, the delete remains');
    assert.equal(entries()[0].mutation.kind, 'delete');

    online();
    await flushOutbox();
    assert.equal(calls.at(-1).op, 'delete');
  });

  it('merges the two profile writers, which share one row', async () => {
    offline();
    syncProfileCategories({ defaultCurrency: 'GBP' });
    syncProfileIdentity({ displayName: 'Laura' });
    assert.equal(entries().length, 1);
    assert.deepEqual(entries()[0].mutation.patch, { default_currency: 'GBP', display_name: 'Laura' });
  });
});

describe('ordering and isolation', () => {
  it('lets other rows through when one row fails', async () => {
    respondWith((c) => (c.payload?.id === 'r1' ? { error: { message: 'offline' } } : { error: null }));
    syncUpsertSplitRecord(record('r1', 10));
    syncUpsertSplitRecord(record('r2', 20));
    await flushOutbox();
    assert.deepEqual(entries().map((e) => e.row), ['split_records:r1'], 'r2 got through');
  });

  it('never lets an update overtake the upsert that creates its row', async () => {
    respondWith((c) => (c.op === 'upsert' ? { error: { message: 'offline' } } : { error: null }));
    enqueue({
      key: 'upsert:trip_payments:p1', uid: UID, row: 'trip_payments:p1',
      mutation: { kind: 'upsert', table: 'trip_payments', row: { id: 'p1' } },
    });
    syncConfirmTripPayment('p1');
    await flushOutbox();

    assert.equal(calls.filter((c) => c.op === 'update').length, 0,
      'the patch was held back, not applied to a row that does not exist yet');
    assert.equal(entries().length, 2, 'both still queued');
  });

  it('never sends another account\'s queue as this one', async () => {
    enqueue({
      key: 'upsert:split_records:r9', uid: 'someone-else', row: 'split_records:r9',
      mutation: { kind: 'upsert', table: 'split_records', row: { id: 'r9' } },
    });
    await flushOutbox();
    assert.equal(calls.length, 0);
    assert.equal(entries().length, 1, 'left for when that account signs back in');
  });
});

describe('what the UI and the pull read off the queue', () => {
  it('reports write vs delete intent per row', async () => {
    offline();
    syncUpsertSplitRecord(record('r1', 10));
    syncDeleteSplitRecord('r2');
    const rows = pendingRows(entries());
    assert.equal(rows.get('split_records:r1'), 'write');
    assert.equal(rows.get('split_records:r2'), 'delete');
    assert.equal(rows.get('split_records:r3'), undefined);
  });

  it('gives a multi-row delete no row key, so it cannot shadow a single row', async () => {
    offline();
    syncDeleteTripPaymentsFor('t1', 'A', 'B');
    assert.equal(entries()[0].row, null);
    assert.equal(pendingRows(entries()).size, 0);
    await flushOutbox();
    assert.deepEqual(calls.at(-1).match, { trip_id: 't1', from_name: 'A', to_name: 'B' });
  });
});

describe('what a pull is allowed to overwrite', () => {
  const dirtyAfter = async (fn) => { offline(); fn(); await flushOutbox(); return pendingRows(entries()); };

  it('replaces everything when nothing is queued', () => {
    const remote = [{ id: 'r1', total: 10 }];
    assert.deepEqual(keepPending('split_records', remote, [{ id: 'r9', total: 99 }], new Map()), remote);
  });

  it('keeps an expense added offline that the server does not list', async () => {
    const dirty = await dirtyAfter(() => syncUpsertSplitRecord(record('mine', 45)));
    const remote = [{ id: 'theirs', total: 10 }];
    const local = [{ id: 'theirs', total: 10 }, { id: 'mine', total: 45 }];

    const merged = keepPending('split_records', remote, local, dirty);
    assert.deepEqual(merged.map((r) => r.id).sort(), ['mine', 'theirs']);
    assert.equal(merged.find((r) => r.id === 'mine').total, 45);
  });

  it('does not revert an unsent edit to the server\'s older copy', async () => {
    const dirty = await dirtyAfter(() => syncUpsertSplitRecord(record('r1', 999)));
    const merged = keepPending('split_records', [{ id: 'r1', total: 10 }], [{ id: 'r1', total: 999 }], dirty);
    assert.equal(merged[0].total, 999);
  });

  it('does not bring back a row deleted offline', async () => {
    const dirty = await dirtyAfter(() => syncDeleteSplitRecord('gone'));
    const remote = [{ id: 'gone', total: 10 }, { id: 'stays', total: 20 }];
    const merged = keepPending('split_records', remote, remote.map((r) => ({ ...r })), dirty);
    assert.deepEqual(merged.map((r) => r.id), ['stays']);
  });

  it('keeps tables separate when two rows share an id', async () => {
    const dirty = await dirtyAfter(() => syncUpsertSplitRecord(record('r1', 10)));
    const remote = [{ id: 'r1', name: 'a trip that happens to share an id' }];
    assert.deepEqual(keepPending('trips', remote, [], dirty), remote);
  });
});
