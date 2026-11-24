/**
 * Pure RevenueCat webhook transition. Null means do not write.
 * Ordering uses event_timestamp_ms, never updated_at and never now().
 */

export type StoredSubscription = {
  user_id: string;
  status: string;
  product_id: string | null;
  expires_at: string | null;
  last_event_at: string | null;
  event_id: string | null;
};

export type RevenueCatWebhookEvent = {
  id?: string;
  type?: string;
  app_user_id?: string;
  event_timestamp_ms?: number | null;
  expiration_at_ms?: number | null;
  product_id?: string | null;
  new_product_id?: string | null;
  transferred_from?: string[];
  transferred_to?: string[];
  store?: string | null;
};

function periodEndMs(event: RevenueCatWebhookEvent, current: StoredSubscription | null): number | null {
  if (typeof event.expiration_at_ms === 'number') return event.expiration_at_ms;
  if (event.expiration_at_ms === null || !current?.expires_at) return null;
  const parsed = Date.parse(current.expires_at);
  return Number.isFinite(parsed) ? parsed : null;
}

function expiresAtIso(event: RevenueCatWebhookEvent, current: StoredSubscription | null): string | null {
  if (typeof event.expiration_at_ms === 'number') return new Date(event.expiration_at_ms).toISOString();
  if (event.expiration_at_ms === null) return null;
  return current?.expires_at ?? null;
}

function stamp(
  event: RevenueCatWebhookEvent,
  at: number,
  fields: Pick<StoredSubscription, 'user_id' | 'status' | 'product_id' | 'expires_at'>,
): StoredSubscription {
  return {
    ...fields,
    last_event_at: new Date(at).toISOString(),
    event_id: event.id ?? null,
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** App users are Supabase auth ids; anything else ($RCAnonymousID:..., aliases) has no row. */
export function isUuid(value: string): boolean {
  return UUID.test(value);
}

function transferRecipient(event: RevenueCatWebhookEvent, sourceId: string): string | null {
  const targets = (event.transferred_to ?? []).filter((id) => id !== sourceId);
  return targets.find(isUuid) ?? null;
}

export function applySubscriptionEvent(
  current: StoredSubscription | null,
  event: RevenueCatWebhookEvent,
): StoredSubscription | null {
  const at = event.event_timestamp_ms;
  if (typeof at !== 'number' || !Number.isFinite(at)) return null;
  if (event.id && current?.event_id === event.id) return null;
  if (current?.last_event_at != null) {
    const recorded = Date.parse(current.last_event_at);
    if (Number.isFinite(recorded) && recorded >= at) return null;
  }

  const userId = event.app_user_id ?? current?.user_id;
  const productId = event.product_id ?? current?.product_id ?? null;
  const expiresAt = expiresAtIso(event, current);
  const endMs = periodEndMs(event, current);
  const inFuture = endMs != null && endMs > Date.now();

  switch (event.type) {
    case 'INITIAL_PURCHASE':
    case 'RENEWAL':
    case 'UNCANCELLATION':
      if (!userId) return null;
      return stamp(event, at, { user_id: userId, status: 'active', product_id: productId, expires_at: expiresAt });
    case 'CANCELLATION':
      if (!userId) return null;
      return stamp(event, at, {
        user_id: userId,
        status: inFuture ? 'grace' : 'expired',
        product_id: productId,
        expires_at: expiresAt,
      });
    case 'EXPIRATION':
      if (!userId) return null;
      return stamp(event, at, { user_id: userId, status: 'expired', product_id: productId, expires_at: expiresAt });
    case 'PRODUCT_CHANGE': {
      if (!userId) return null;
      const nextProduct = event.new_product_id ?? event.product_id ?? current?.product_id ?? null;
      return stamp(event, at, {
        user_id: userId,
        status: inFuture ? 'active' : 'expired',
        product_id: nextProduct,
        expires_at: expiresAt,
      });
    }
    case 'TRANSFER': {
      if (!current) return null;
      const from = event.transferred_from ?? [];
      if (!from.includes(current.user_id)) return null;
      const targets = event.transferred_to ?? [];
      if (targets.length === 0) return null;
      const recipient = transferRecipient(event, current.user_id);
      if (!recipient) {
        return stamp(event, at, {
          user_id: current.user_id,
          status: 'expired',
          product_id: current.product_id,
          expires_at: current.expires_at,
        });
      }
      return stamp(event, at, {
        user_id: recipient,
        status: current.status,
        product_id: current.product_id,
        expires_at: current.expires_at,
      });
    }
    case 'BILLING_ISSUE':
      return null;
    default:
      return null;
  }
}
