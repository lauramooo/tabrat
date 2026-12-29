// The pull, end to end: the real pullRemoteStateAndReplace against the real Zustand store, with
// only the network stubbed. This is the integration the unit tests can't reach — that "remote
// wins" no longer means "this device's unsent work is deleted".

import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { calls, resetSupabase, respondWith, seedTables, supabase } from './stubs/supabase.mjs';
import { pullRemoteStateAndReplace, refreshFromServer } from '@/lib/authSync';
import { enqueue, flushOutbox, retryFailed, useSyncStore } from '@/lib/outbox';
import { setSyncUserId } from '@/lib/syncSession';
import { useSplitStore } from '@/store/useSplitStore';
import { syncUpsertSplitRecord } from '@/lib/sync';
import { getStorageItem, setStorageItem } from '@/utils/profileStorage';

const UID = 'user-1';
const offline = () => respondWith(() => ({ error: { message: 'network request failed' } }));
const online = () => respondWith(() => ({ error: null }));

const store = () => useSplitStore.getState();
const history = () => store().history;
const ids = (rows) => rows.map((r) => r.id).sort();

/** A split_records row as the server would return it. */
const remoteExpense = (id, total, extra = {}) => ({
  id, user_id: 'housemate', date: '2026-12-01T00:00:00.000Z', restaurant_name: id,
  total, people: ['A', 'B'], item_count: 1, trip_id: 't1', currency: 'USD', ...extra,
});

/** An expense as this device holds it locally. */
const localExpense = (id, total) => ({
  id, date: '2026-12-01T00:00:00.000Z', restaurantName: id, total,
  people: ['A', 'B'], itemCount: 1, tripId: 't1', currency: 'USD',
});

beforeEach(async () => {
  online();
  await flushOutbox();
  useSyncStore.setState({ entries: [], lastPulledAt: null });
  await retryFailed();
  resetSupabase();
  useSplitStore.setState({
    trips: [], homes: [], friends: [], history: [], tripPayments: [], homePayments: [],
  });
  setSyncUserId(UID);
  seedTables({ profiles: [], trips: [], homes: [], friends: [], split_records: [], trip_payments: [], home_payments: [] });
});

describe('a clean pull', () => {
  it('replaces local state with what the server has', async () => {
    useSplitStore.setState({ history: [localExpense('stale', 1)] });
    seedTables({ split_records: [remoteExpense('theirs', 30)] });

    await pullRemoteStateAndReplace(UID);

    assert.deepEqual(ids(history()), ['theirs'], 'the stale local row is gone');
    assert.equal(history()[0].total, 30);
  });

  it('records when it happened, so a figure can say how fresh it is', async () => {
    assert.equal(useSyncStore.getState().lastPulledAt, null);
    await pullRemoteStateAndReplace(UID);
    assert.ok(useSyncStore.getState().lastPulledAt > 0);
  });

  it('brings in a housemate\'s expense alongside your own', async () => {
    seedTables({ split_records: [remoteExpense('mine', 10, { user_id: UID }), remoteExpense('theirs', 20)] });
    await pullRemoteStateAndReplace(UID);
    assert.deepEqual(ids(history()), ['mine', 'theirs']);
  });
});

describe('a pull with work still queued', () => {
  it('does NOT delete an expense that has not uploaded yet', async () => {
    // The scenario that used to lose money: added on a bad connection, so it's on this phone and
    // nowhere else. The server's list cannot be taken as the whole truth yet.
    offline();
    useSplitStore.setState({ history: [localExpense('mine', 45)] });
    syncUpsertSplitRecord(localExpense('mine', 45));
    await flushOutbox();
    assert.equal(useSyncStore.getState().entries.length, 1, 'queued, unsent');

    seedTables({ split_records: [remoteExpense('theirs', 20)] });
    await pullRemoteStateAndReplace(UID);

    assert.deepEqual(ids(history()), ['mine', 'theirs'], 'kept mine, picked up theirs');
    assert.equal(history().find((r) => r.id === 'mine').total, 45);
  });

  it('keeps an unsent edit rather than reverting to the server\'s older copy', async () => {
    offline();
    useSplitStore.setState({ history: [localExpense('r1', 999)] });
    syncUpsertSplitRecord(localExpense('r1', 999));
    await flushOutbox();

    seedTables({ split_records: [remoteExpense('r1', 10)] });
    await pullRemoteStateAndReplace(UID);

    assert.equal(history()[0].total, 999, 'the edit survived the pull');
  });

  it('sends what is queued before reading back', async () => {
    // Enqueued without the usual flush alongside it, so the pull is the only thing that can send
    // it — which is the property under test.
    enqueue({
      key: 'upsert:split_records:mine', uid: UID, row: 'split_records:mine',
      mutation: { kind: 'upsert', table: 'split_records', row: { id: 'mine', total: 45 } },
    });
    seedTables({ split_records: [remoteExpense('mine', 45, { user_id: UID })] });

    await pullRemoteStateAndReplace(UID);

    assert.equal(useSyncStore.getState().entries.length, 0, 'flushed on the way in');
    assert.ok(calls.some((c) => c.op === 'upsert' && c.payload.id === 'mine'), 'it really went');
    assert.deepEqual(ids(history()), ['mine']);
  });

  it('holds back a write that is still in backoff, and protects it instead', async () => {
    // A write that just failed is not retried milliseconds later — so the pull must not treat the
    // server's list as complete. Being queued is exactly what keeps the local row alive.
    offline();
    useSplitStore.setState({ history: [localExpense('mine', 45)] });
    syncUpsertSplitRecord(localExpense('mine', 45));
    await flushOutbox();

    seedTables({ split_records: [] });
    await pullRemoteStateAndReplace(UID);

    assert.equal(useSyncStore.getState().entries.length, 1, 'still queued, waiting out its backoff');
    assert.deepEqual(ids(history()), ['mine'], 'and still on this device');
  });

  it('leaves a row deleted locally deleted, even though the server still lists it', async () => {
    offline();
    useSplitStore.setState({ history: [localExpense('gone', 10), localExpense('stays', 20)] });
    useSplitStore.getState().deleteHistory('gone');
    await flushOutbox();

    seedTables({ split_records: [remoteExpense('gone', 10), remoteExpense('stays', 20)] });
    await pullRemoteStateAndReplace(UID);

    assert.deepEqual(ids(history()), ['stays'], 'the delete was not undone by the pull');
  });
});

describe('when pulls happen', () => {
  it('is throttled, so several triggers at once cost one read', async () => {
    seedTables({ split_records: [remoteExpense('theirs', 20)] });

    await refreshFromServer({ force: true });
    const first = useSyncStore.getState().lastPulledAt;

    await refreshFromServer(); // a screen focusing right after
    await refreshFromServer(); // and another
    assert.equal(useSyncStore.getState().lastPulledAt, first, 'no second read');
  });

  it('reads again when forced, which is what a realtime event does', async () => {
    await refreshFromServer({ force: true });
    const first = useSyncStore.getState().lastPulledAt;
    await new Promise((r) => setTimeout(r, 2));

    await refreshFromServer({ force: true });
    assert.ok(useSyncStore.getState().lastPulledAt > first);
  });

  it('does nothing at all when signed out', async () => {
    setSyncUserId(null);
    await refreshFromServer({ force: true });
    assert.equal(useSyncStore.getState().lastPulledAt, null);
    assert.equal(supabase.channels.length, 0);
  });
});

describe('how you like to be paid', () => {
  const profileWrites = () => calls.filter((c) => c.table === 'profiles' && c.op === 'update');
  const me = (extra = {}) => ({ id: UID, display_name: 'Lei', pay_handles: {}, default_pay_app: null, ...extra });

  it('uploads preferences saved on this phone that never reached the account, starring one if none is', async () => {
    await setStorageItem('payment_handles', JSON.stringify({ venmo: '@lei' }));
    await setStorageItem('default_pay_app', '');
    seedTables({ profiles: [me()] });

    await pullRemoteStateAndReplace(UID);
    await flushOutbox();

    const write = profileWrites().at(-1);
    assert.ok(write, 'the account is caught up');
    assert.deepEqual(write.payload.pay_handles, { venmo: '@lei' });
    // Others only see an account with a preferred app, so the one handle stands in as it.
    assert.equal(write.payload.default_pay_app, 'venmo');
  });

  it('leaves an account that already has them alone', async () => {
    await setStorageItem('payment_handles', JSON.stringify({ venmo: '@lei' }));
    seedTables({ profiles: [me({ pay_handles: { venmo: '@lei' }, default_pay_app: 'venmo' })] });
    await pullRemoteStateAndReplace(UID);
    await flushOutbox();
    assert.equal(profileWrites().length, 0);
  });

  it('gives a new phone with none of its own the account\'s', async () => {
    await setStorageItem('payment_handles', '{}');
    await setStorageItem('default_pay_app', '');
    seedTables({ profiles: [me({ pay_handles: { zelle: 'sam@example.com' }, default_pay_app: 'zelle' })] });
    await pullRemoteStateAndReplace(UID);
    assert.deepEqual(JSON.parse(await getStorageItem('payment_handles')), { zelle: 'sam@example.com' });
    assert.equal(await getStorageItem('default_pay_app'), 'zelle');
  });
});
