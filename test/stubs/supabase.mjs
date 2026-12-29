// A recording stand-in for the Supabase client.
//
// Every query the code under test builds is pushed to `calls`, so a test can assert on what would
// actually have gone over the wire. `respondWith` decides what the server says back — including
// failing, which is the case the real client makes hard to provoke.

export const calls = [];
let writeResponder = () => ({ error: null });
let tableRows = {};

/** What a write gets back. Return `{ error }` to fail it. */
export function respondWith(fn) { writeResponder = fn; }

/** What `.select('*')` returns, per table. */
export function seedTables(rows) { tableRows = rows; }

export function resetSupabase() {
  calls.length = 0;
  writeResponder = () => ({ error: null });
  tableRows = {};
}

function thenable(call, resolve) {
  const self = {
    match(m) { call.match = m; return self; },
    in(col, ids) { call.inIds = { col, ids }; return self; },
    eq(col, value) { (call.eq ??= {})[col] = value; return self; },
    or(filter) { call.or = filter; return self; },
    maybeSingle() { call.single = true; return self; },
    then(ok, fail) {
      calls.push(call);
      return Promise.resolve(resolve(call)).then(ok, fail);
    },
  };
  return self;
}

export const supabase = {
  from(table) {
    const write = (op, payload) => thenable({ table, op, payload, match: null, inIds: null }, (c) => writeResponder(c));
    return {
      upsert: (row) => write('upsert', row),
      update: (patch) => write('update', patch),
      delete: () => write('delete', null),
      select: () => thenable({ table, op: 'select', payload: null }, (c) => {
        const rows = tableRows[c.table] ?? [];
        const filtered = c.eq
          ? rows.filter((r) => Object.entries(c.eq).every(([k, v]) => r[k] === v))
          : rows;
        return { data: c.single ? (filtered[0] ?? null) : filtered, error: null };
      }),
    };
  },

  rpc: (fn, args) => thenable({ table: `rpc:${fn}`, op: 'rpc', payload: args }, () => ({ data: null, error: null })),

  // Realtime: records what was subscribed to, and lets a test fire an event.
  channels: [],
  channel(name) {
    const ch = {
      name, topics: [], subscribed: false, removed: false,
      on(_kind, filter, cb) { ch.topics.push({ filter, cb }); return ch; },
      subscribe() { ch.subscribed = true; return ch; },
      emit(table) { for (const t of ch.topics) if (t.filter.table === table) t.cb({ table }); },
    };
    supabase.channels.push(ch);
    return ch;
  },
  removeChannel(ch) { ch.removed = true; return Promise.resolve('ok'); },

  auth: {
    callbacks: [],
    onAuthStateChange(cb) {
      supabase.auth.callbacks.push(cb);
      return { data: { subscription: { unsubscribe() {} } } };
    },
    /** Fakes a sign-in / sign-out / token refresh reaching the app. */
    emit(event, session) { for (const cb of supabase.auth.callbacks) cb(event, session); },
  },
};
