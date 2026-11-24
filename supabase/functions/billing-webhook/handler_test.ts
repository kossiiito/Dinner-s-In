import { assert, assertEquals, assertFalse } from 'jsr:@std/assert@1';

import { handleWebhook, type StoredRow, type SubscriptionRow, type SubscriptionStore } from './handler.ts';

const SECRET = 'whsec-test';
const USER_A = 'a4111111-1111-4111-8111-111111111111';
const USER_B = 'b4222222-2222-4222-8222-222222222222';
const DAY = 86_400_000;

type FakeStore = SubscriptionStore & {
  rows: Map<string, StoredRow>;
  calls: string[];
};

/** In-memory store with the same guard the PostgREST update uses. */
function fakeStore(
  options: {
    onFirstInsert?: (rows: Map<string, StoredRow>) => void;
    onFirstUpdate?: (rows: Map<string, StoredRow>) => void;
    failWith?: string;
    insertError?: { code: string; message: string };
  } = {},
): FakeStore {
  const rows = new Map<string, StoredRow>();
  const calls: string[] = [];
  let inserts = 0;
  let updates = 0;
  let nextId = 1;

  function toStored(id: string, row: SubscriptionRow): StoredRow {
    return {
      id,
      snapshot: {
        user_id: row.user_id,
        status: row.status,
        product_id: row.product_id,
        expires_at: row.expires_at,
        last_event_at: row.last_event_at,
        event_id: row.metadata.event_id,
      },
    };
  }

  return {
    rows,
    calls,
    load(userId) {
      calls.push(`load:${userId}`);
      if (options.failWith) return Promise.reject(new Error(options.failWith));
      return Promise.resolve(rows.get(userId) ?? null);
    },
    insert(row) {
      calls.push(`insert:${row.user_id}`);
      inserts += 1;
      if (options.insertError) return Promise.reject(options.insertError);
      if (inserts === 1) options.onFirstInsert?.(rows);
      if (rows.has(row.user_id)) return Promise.resolve(false);
      rows.set(row.user_id, toStored(`row-${nextId++}`, row));
      return Promise.resolve(true);
    },
    update(id, row) {
      calls.push(`update:${id}`);
      updates += 1;
      if (updates === 1) options.onFirstUpdate?.(rows);
      for (const [userId, stored] of rows) {
        if (stored.id !== id) continue;
        const recorded = stored.snapshot.last_event_at;
        if (recorded !== null && Date.parse(recorded) >= Date.parse(row.last_event_at ?? '')) return Promise.resolve();
        if (row.user_id !== userId && rows.has(row.user_id)) {
          return Promise.reject({ code: '23505', message: 'duplicate key value violates unique constraint' });
        }
        rows.delete(userId);
        rows.set(row.user_id, toStored(id, row));
      }
      return Promise.resolve();
    },
  };
}

function seed(store: FakeStore, userId: string, fields: Partial<StoredRow['snapshot']> = {}): void {
  store.rows.set(userId, {
    id: `seed-${userId.slice(0, 4)}`,
    snapshot: {
      user_id: userId,
      status: 'active',
      product_id: 'premium_monthly',
      expires_at: new Date(Date.now() + 10 * DAY).toISOString(),
      last_event_at: new Date(Date.now() - 5 * DAY).toISOString(),
      event_id: 'evt-seed',
      ...fields,
    },
  });
}

function webhook(event: Record<string, unknown>, auth = `Bearer ${SECRET}`): Request {
  return new Request('http://localhost/billing-webhook', {
    method: 'POST',
    headers: { Authorization: auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({ event }),
  });
}

function purchase(userId: string, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'evt-1',
    type: 'INITIAL_PURCHASE',
    app_user_id: userId,
    event_timestamp_ms: Date.now() - DAY,
    expiration_at_ms: Date.now() + 30 * DAY,
    product_id: 'premium_monthly',
    store: 'PLAY_STORE',
    ...overrides,
  };
}

function run(req: Request, store: FakeStore | null, logs: string[] = []): Promise<Response> {
  return handleWebhook(req, {
    secret: SECRET,
    openStore: () => store,
    log: (line) => logs.push(line),
  });
}

Deno.test('rejects a wrong, longer, missing or unset secret with 401', async () => {
  const store = fakeStore();
  for (const auth of [`Bearer ${SECRET}x`, `Bearer ${SECRET.slice(1)}`, '', SECRET]) {
    const res = await run(webhook(purchase(USER_A), auth), store);
    assertEquals(res.status, 401);
  }
  const unset = await handleWebhook(webhook(purchase(USER_A)), { secret: undefined, openStore: () => store });
  assertEquals(unset.status, 401);
  assertEquals(store.calls, []);
});

Deno.test('skips a non-UUID app_user_id with 200 and a fixed log line', async () => {
  const store = fakeStore();
  const logs: string[] = [];
  const res = await run(webhook(purchase('$RCAnonymousID:abc123')), store, logs);
  assertEquals(res.status, 200);
  assertEquals(await res.json(), { ok: true, skipped: 'non_uuid_app_user_id' });
  assertEquals(logs, ['[billing-webhook] skipped: app_user_id is not a uuid']);
  assertEquals(store.calls, []);
});

Deno.test('skips unknown event types with 200 without touching the store', async () => {
  const store = fakeStore();
  const res = await run(webhook(purchase(USER_A, { type: 'SUBSCRIBER_ALIAS' })), store);
  assertEquals(res.status, 200);
  assertEquals(await res.json(), { ok: true, skipped: 'SUBSCRIBER_ALIAS' });
  assertEquals(store.calls, []);
});

Deno.test('returns a fixed error code instead of the raw database message', async () => {
  const store = fakeStore({ failWith: 'relation "subscriptions" secret detail' });
  const res = await run(webhook(purchase(USER_A)), store);
  assertEquals(res.status, 500);
  const text = await res.text();
  assertEquals(JSON.parse(text), { error: 'webhook_error' });
  assertFalse(text.includes('secret detail'));
});

Deno.test('rejects a body that is not JSON with 400', async () => {
  const req = new Request('http://localhost/billing-webhook', {
    method: 'POST',
    headers: { Authorization: `Bearer ${SECRET}` },
    body: '{not json',
  });
  const res = await run(req, fakeStore());
  assertEquals(res.status, 400);
  assertEquals(await res.json(), { error: 'invalid_payload' });
});

Deno.test('first write inserts one row', async () => {
  const store = fakeStore();
  const res = await run(webhook(purchase(USER_A)), store);
  assertEquals(res.status, 200);
  assertEquals(store.rows.size, 1);
  assertEquals(store.rows.get(USER_A)?.snapshot.status, 'active');
});

Deno.test('a racing first write that lost the insert reapplies against the stored row', async () => {
  // Another delivery inserted an older event between our load and insert.
  const store = fakeStore({
    onFirstInsert: (rows) =>
      rows.set(USER_A, {
        id: 'racer',
        snapshot: {
          user_id: USER_A,
          status: 'expired',
          product_id: 'premium_monthly',
          expires_at: null,
          last_event_at: new Date(Date.now() - 3 * DAY).toISOString(),
          event_id: 'evt-racer',
        },
      }),
  });
  const res = await run(webhook(purchase(USER_A)), store);
  assertEquals(res.status, 200);
  assertEquals(store.calls, [`load:${USER_A}`, `insert:${USER_A}`, `load:${USER_A}`, 'update:racer']);
  assertEquals(store.rows.size, 1);
  assertEquals(store.rows.get(USER_A)?.snapshot.status, 'active');
  assertEquals(store.rows.get(USER_A)?.snapshot.event_id, 'evt-1');
});

Deno.test('a racing first write keeps the stored row when it holds a newer event', async () => {
  const store = fakeStore({
    onFirstInsert: (rows) =>
      rows.set(USER_A, {
        id: 'racer',
        snapshot: {
          user_id: USER_A,
          status: 'expired',
          product_id: 'premium_monthly',
          expires_at: null,
          last_event_at: new Date(Date.now() - 1000).toISOString(),
          event_id: 'evt-newer',
        },
      }),
  });
  const res = await run(webhook(purchase(USER_A)), store);
  assertEquals(res.status, 200);
  assertEquals(store.rows.get(USER_A)?.snapshot.event_id, 'evt-newer');
  assertFalse(store.calls.some((call) => call.startsWith('update:')));
});

Deno.test('a duplicate delivery of the same event writes once', async () => {
  const store = fakeStore();
  const event = purchase(USER_A);
  assertEquals((await run(webhook(event), store)).status, 200);
  assertEquals((await run(webhook(event), store)).status, 200);
  assertEquals(store.calls.filter((call) => call.startsWith('insert:') || call.startsWith('update:')).length, 1);
});

Deno.test('an out-of-order older event does not overwrite a newer row', async () => {
  const store = fakeStore();
  seed(store, USER_A, { status: 'expired', last_event_at: new Date(Date.now() - DAY).toISOString() });
  const res = await run(
    webhook(purchase(USER_A, { id: 'evt-old', type: 'RENEWAL', event_timestamp_ms: Date.now() - 2 * DAY })),
    store,
  );
  assertEquals(res.status, 200);
  assertEquals(store.rows.get(USER_A)?.snapshot.status, 'expired');
});

Deno.test('TRANSFER loads only UUID sources and moves the row to the UUID recipient', async () => {
  const store = fakeStore();
  seed(store, USER_A);
  const res = await run(
    webhook({
      id: 'evt-transfer',
      type: 'TRANSFER',
      event_timestamp_ms: Date.now() - 1000,
      transferred_from: ['$RCAnonymousID:old', USER_A],
      transferred_to: ['$RCAnonymousID:new', USER_B],
    }),
    store,
  );
  assertEquals(res.status, 200);
  assertFalse(store.calls.some((call) => call.includes('$RCAnonymousID')));
  assertEquals(store.rows.get(USER_B)?.snapshot.status, 'active');
  assert(!store.rows.has(USER_A));
});

Deno.test('TRANSFER to a non-UUID recipient expires the source instead of writing that id', async () => {
  const store = fakeStore();
  seed(store, USER_A);
  const res = await run(
    webhook({
      id: 'evt-transfer',
      type: 'TRANSFER',
      event_timestamp_ms: Date.now() - 1000,
      transferred_from: [USER_A],
      transferred_to: ['custom-alias'],
    }),
    store,
  );
  assertEquals(res.status, 200);
  assertFalse(store.calls.some((call) => call.includes('custom-alias')));
  assertEquals(store.rows.get(USER_A)?.snapshot.status, 'expired');
});

Deno.test('an event for a deleted account returns 200 so RevenueCat stops retrying', async () => {
  const store = fakeStore({ insertError: { code: '23503', message: 'violates foreign key constraint' } });
  const logs: string[] = [];
  const res = await run(webhook(purchase(USER_A)), store, logs);
  assertEquals(res.status, 200);
  assertEquals(await res.json(), { ok: true, skipped: 'unknown_user' });
  assertEquals(logs, ['[billing-webhook] skipped: no profile for app_user_id']);
});

Deno.test('TRANSFER whose recipient row appears mid-move expires the source and updates the recipient', async () => {
  const store = fakeStore({
    // A parallel delivery for USER_B inserts its row after we loaded "no recipient".
    onFirstUpdate: (rows) =>
      rows.set(USER_B, {
        id: 'racer-b',
        snapshot: {
          user_id: USER_B,
          status: 'expired',
          product_id: 'premium_monthly',
          expires_at: null,
          last_event_at: new Date(Date.now() - 4 * DAY).toISOString(),
          event_id: 'evt-racer-b',
        },
      }),
  });
  seed(store, USER_A);
  const res = await run(
    webhook({
      id: 'evt-transfer',
      type: 'TRANSFER',
      event_timestamp_ms: Date.now() - 1000,
      transferred_from: [USER_A],
      transferred_to: [USER_B],
    }),
    store,
  );
  assertEquals(res.status, 200);
  assertEquals(store.rows.get(USER_B)?.snapshot.status, 'active');
  assertEquals(store.rows.get(USER_B)?.snapshot.event_id, 'evt-transfer');
  assertEquals(store.rows.get(USER_A)?.snapshot.status, 'expired');
});
