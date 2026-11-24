import { assertEquals } from 'jsr:@std/assert@1';

import { applySubscriptionEvent, type StoredSubscription } from './applySubscriptionEvent.ts';

const USER = 'user-1';
const SOURCE = '5a000000-0000-4000-8000-000000000001';
const DEST = 'de000000-0000-4000-8000-000000000002';
const T1 = 1_700_000_000_000;
const T2 = 1_700_000_100_000;
const T3 = 1_700_000_200_000;
const T4 = 1_700_000_300_000;

function row(patch: Partial<StoredSubscription> = {}): StoredSubscription {
  return {
    user_id: USER,
    status: 'active',
    product_id: 'premium_monthly',
    expires_at: new Date(Date.now() + 86_400_000).toISOString(),
    last_event_at: new Date(T2).toISOString(),
    event_id: 'evt-renewal',
    ...patch,
  };
}

Deno.test('an older EXPIRATION does not replace a newer active row', () => {
  const current = row();
  const next = applySubscriptionEvent(current, {
    id: 'evt-expire',
    type: 'EXPIRATION',
    app_user_id: USER,
    event_timestamp_ms: T1,
    expiration_at_ms: T1,
    product_id: 'premium_monthly',
  });

  assertEquals(next, null);
  assertEquals(current.status, 'active');
});

Deno.test('a newer CANCELLATION with a future period becomes grace, then UNCANCELLATION becomes active', () => {
  const future = Date.now() + 86_400_000;
  const cancelled = applySubscriptionEvent(row(), {
    id: 'evt-cancel',
    type: 'CANCELLATION',
    app_user_id: USER,
    event_timestamp_ms: T3,
    expiration_at_ms: future,
    product_id: 'premium_monthly',
  });

  assertEquals(cancelled?.status, 'grace');
  assertEquals(cancelled?.expires_at, new Date(future).toISOString());

  const restored = applySubscriptionEvent(cancelled, {
    id: 'evt-uncancel',
    type: 'UNCANCELLATION',
    app_user_id: USER,
    event_timestamp_ms: T4,
    expiration_at_ms: future,
    product_id: 'premium_monthly',
  });

  assertEquals(restored?.status, 'active');
  assertEquals(restored?.product_id, 'premium_monthly');
});

Deno.test('PRODUCT_CHANGE stores the new product id', () => {
  const future = Date.now() + 86_400_000;
  const next = applySubscriptionEvent(row({ product_id: 'premium_monthly' }), {
    id: 'evt-change',
    type: 'PRODUCT_CHANGE',
    app_user_id: USER,
    event_timestamp_ms: T3,
    product_id: 'premium_monthly',
    new_product_id: 'premium_yearly',
    expiration_at_ms: future,
  });

  assertEquals(next?.product_id, 'premium_yearly');
  assertEquals(next?.status, 'active');
  assertEquals(next?.expires_at, new Date(future).toISOString());
});

Deno.test('TRANSFER moves the subscription to the recipient', () => {
  const current = row({ user_id: SOURCE, status: 'grace', event_id: 'evt-old' });
  const next = applySubscriptionEvent(current, {
    id: 'evt-transfer',
    type: 'TRANSFER',
    event_timestamp_ms: T3,
    transferred_from: [`$RCAnonymousID:${SOURCE}`, SOURCE],
    transferred_to: [`$RCAnonymousID:${DEST}`, DEST],
  });

  assertEquals(next?.user_id, DEST);
  assertEquals(next?.status, 'grace');
  const sourceStillPremium =
    next?.user_id === SOURCE && (next.status === 'active' || next.status === 'grace');
  assertEquals(sourceStillPremium, false);
});

Deno.test('the same event id a second time does not change the row', () => {
  const event = {
    id: 'evt-renewal-2',
    type: 'RENEWAL' as const,
    app_user_id: USER,
    event_timestamp_ms: T3,
    expiration_at_ms: Date.now() + 86_400_000,
    product_id: 'premium_yearly',
  };
  const once = applySubscriptionEvent(row(), event);
  const twice = applySubscriptionEvent(once, event);

  assertEquals(twice, null);
  assertEquals(once?.status, 'active');
  assertEquals(once?.product_id, 'premium_yearly');
});

Deno.test('an equal timestamp does not change the row', () => {
  const current = row();
  const next = applySubscriptionEvent(current, {
    id: 'evt-other',
    type: 'EXPIRATION',
    app_user_id: USER,
    event_timestamp_ms: T2,
    product_id: 'premium_monthly',
  });

  assertEquals(next, null);
  assertEquals(current.status, 'active');
});

Deno.test('a missing timestamp does not return a row to write', () => {
  const next = applySubscriptionEvent(row({ status: 'active' }), {
    id: 'evt-missing',
    type: 'EXPIRATION',
    app_user_id: USER,
    product_id: 'premium_monthly',
  });

  assertEquals(next, null);
});

Deno.test('BILLING_ISSUE does not replace a future premium row', () => {
  const current = row();
  const next = applySubscriptionEvent(current, {
    id: 'evt-billing',
    type: 'BILLING_ISSUE',
    app_user_id: USER,
    event_timestamp_ms: T3,
    expiration_at_ms: Date.now() + 86_400_000,
    product_id: 'premium_monthly',
  });

  assertEquals(next, null);
  assertEquals(current.status, 'active');
});

Deno.test('TRANSFER to a non-UUID id expires the source instead of moving it there', () => {
  const current = row({ user_id: SOURCE, status: 'active', event_id: 'evt-old' });
  const next = applySubscriptionEvent(current, {
    id: 'evt-alias',
    type: 'TRANSFER',
    event_timestamp_ms: T4,
    transferred_from: [SOURCE],
    transferred_to: ['custom-alias'],
  });
  assertEquals(next?.user_id, SOURCE);
  assertEquals(next?.status, 'expired');
});
