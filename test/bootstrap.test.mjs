// The runtime wiring: what bootstrapAuthSync actually hooks up, and whether a whole offline →
// online round trip ends with everyone holding the same numbers.

import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { AppState } from './stubs/react-native.mjs';
import { calls, resetSupabase, respondWith, seedTables, supabase } from './stubs/supabase.mjs';
import { bootstrapAuthSync } from '@/lib/authSync';
import { flushOutbox, retryFailed, useSyncStore } from '@/lib/outbox';
import { setSyncUserId } from '@/lib/syncSession';
import { useSplitStore } from '@/store/useSplitStore';
import { syncUpsertSplitRecord } from '@/lib/sync';

const UID = 'user-1';
const SESSION = { user: { id: UID } };
const offline = () => respondWith(() => ({ error: { message: 'network request failed' } }));
const online = () => respondWith(() => ({ error: null }));
const settle = () => new Promise(setImmediate);

const localExpense = (id, total) => ({
  id, date: '2026-12-01T00:00:00.000Z', restaurantName: id, total,
  people: ['A', 'B'], itemCount: 1, tripId: 't1', currency: 'USD',
});

let stop;

beforeEach(async () => {
  online();
  await flushOutbox();
  useSyncStore.setState({ entries: [], lastPulledAt: null });
  await retryFailed();
  resetSupabase();
  supabase.auth.callbacks.length = 0;
  supabase.channels.length = 0;
  AppState.listeners.clear();
  useSplitStore.setState({ trips: [], homes: [], friends: [], history: [], tripPayments: [], homePayments: [] });
  setSyncUserId(null);
  seedTables({ profiles: [], trips: [], homes: [], friends: [], split_records: [], trip_payments: [], home_payments: [] });
  stop = bootstrapAuthSync();
});

afterEach(() => { stop?.(); });

describe('what signing in sets up', () => {
  it('subscribes to every shared table and reads the server', async () => {
    supabase.auth.emit('SIGNED_IN', SESSION);
    await settle();

    assert.equal(supabase.channels.length, 1, 'one realtime channel');
    const ch = supabase.channels[0];
    assert.equal(ch.subscribed, true);
    assert.deepEqual(
      ch.topics.map((t) => t.filter.table).sort(),
      ['auto_nudges', 'home_payments', 'homes', 'split_records', 'trip_payments', 'trips'],
      'every table a group shares',
    );
    assert.ok(useSyncStore.getState().lastPulledAt > 0, 'and pulled');
  });

  it('does not open a second channel on a token refresh', async () => {
    supabase.auth.emit('SIGNED_IN', SESSION);
    await settle();
    supabase.auth.emit('TOKEN_REFRESHED', SESSION);
    await settle();
    assert.equal(supabase.channels.filter((c) => !c.removed).length, 1);
  });

  it('drops the old channel when a different account signs in', async () => {
    supabase.auth.emit('SIGNED_IN', SESSION);
    await settle();
    supabase.auth.emit('SIGNED_IN', { user: { id: 'user-2' } });
    await settle();

    assert.equal(supabase.channels.length, 2);
    assert.equal(supabase.channels[0].removed, true, 'the first account stopped listening');
    assert.equal(supabase.channels[1].removed, false);
  });

  it('tears everything down on sign-out', async () => {
    supabase.auth.emit('SIGNED_IN', SESSION);
    await settle();
    supabase.auth.emit('SIGNED_OUT', null);
    await settle();

    assert.equal(supabase.channels[0].removed, true);
    assert.equal(useSyncStore.getState().entries.length, 0);
  });
});

describe('coming back to the app', () => {
  it('sends what is queued and reads the server again', async () => {
    supabase.auth.emit('SIGNED_IN', SESSION);
    await settle();
    const pulledAt = useSyncStore.getState().lastPulledAt;

    // Backgrounded, a housemate adds rent, then the app comes back.
    seedTables({ split_records: [{
      id: 'rent', user_id: 'housemate', date: '2026-12-01T00:00:00.000Z', restaurant_name: 'rent',
      total: 1800, people: ['A', 'B'], item_count: 1, home_id: 'h1', currency: 'USD',
    }] });
    await new Promise((r) => setTimeout(r, 2));
    AppState.emit('background');
    AppState.emit('active');
    await settle();

    assert.ok(useSyncStore.getState().lastPulledAt > pulledAt, 'read again on foreground');
    assert.deepEqual(useSplitStore.getState().history.map((r) => r.id), ['rent'],
      "the housemate's expense arrived without a cold start");
  });

  it('ignores the foreground while signed out', async () => {
    AppState.emit('active');
    await settle();
    assert.equal(useSyncStore.getState().lastPulledAt, null);
    assert.equal(calls.length, 0);
  });
});

describe('the whole round trip', () => {
  it('ends with the server holding what the phone shows', async () => {
    supabase.auth.emit('SIGNED_IN', SESSION);
    await settle();

    // 1. An expense added on a bad connection: local only, and the write fails.
    offline();
    const expense = localExpense('electric', 180);
    useSplitStore.setState({ history: [expense] });
    syncUpsertSplitRecord(expense);
    await flushOutbox();

    assert.equal(useSyncStore.getState().entries.length, 1, 'queued, not lost');
    assert.equal(useSyncStore.getState().entries[0].failed, false, 'and not given up on');

    // 2. A pull while still offline must not erase it — the old behaviour's data loss.
    seedTables({ split_records: [] });
    AppState.emit('active');
    await settle();
    assert.deepEqual(useSplitStore.getState().history.map((r) => r.id), ['electric'],
      'survived a pull that did not list it');

    // 3. Signal comes back. The retry tap (or the timer) gets it out.
    online();
    await retryFailed();
    assert.equal(useSyncStore.getState().entries.length, 0, 'the queue is empty');
    const sent = calls.find((c) => c.op === 'upsert' && c.payload?.id === 'electric');
    assert.ok(sent, 'it really reached the server');
    assert.equal(sent.payload.total, 180, 'with the right amount');

    // 4. And now that the server has it, a pull agrees with the phone.
    seedTables({ split_records: [{
      id: 'electric', user_id: UID, date: expense.date, restaurant_name: 'electric',
      total: 180, people: ['A', 'B'], item_count: 1, home_id: 'h1', currency: 'USD',
    }] });
    AppState.emit('active');
    await settle();

    const after = useSplitStore.getState().history;
    assert.deepEqual(after.map((r) => r.id), ['electric']);
    assert.equal(after[0].total, 180, 'one expense, one amount, both sides agree');
  });
});
