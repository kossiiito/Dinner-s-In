/**
 * RevenueCat webhook → mirror subscription state in `subscriptions`.
 * A write lands only when event_timestamp_ms is newer than last_event_at.
 * The store is injected so the request flow is testable without a database.
 */
import { isAuthorized } from '../_shared/bearerAuth.ts';
import {
  applySubscriptionEvent,
  isUuid,
  type RevenueCatWebhookEvent,
  type StoredSubscription,
} from './applySubscriptionEvent.ts';

export type StoredRow = { id: string; snapshot: StoredSubscription };

export type SubscriptionRow = {
  user_id: string;
  provider: 'revenuecat';
  status: string;
  product_id: string | null;
  expires_at: string | null;
  last_event_at: string | null;
  metadata: { event_type: string | null; event_id: string | null; store: string | null };
};

export interface SubscriptionStore {
  load(userId: string): Promise<StoredRow | null>;
  /** False when a row for (user_id, provider) already exists; nothing is written then. */
  insert(row: SubscriptionRow): Promise<boolean>;
  /** Writes only when the stored last_event_at is null or older than row.last_event_at. */
  update(id: string, row: SubscriptionRow): Promise<void>;
}

export type WebhookDeps = {
  secret: string | undefined;
  /** Null when the service-role environment is missing. */
  openStore: () => SubscriptionStore | null;
  log?: (line: string) => void;
};

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const WRITTEN_TYPES = new Set([
  'INITIAL_PURCHASE',
  'RENEWAL',
  'UNCANCELLATION',
  'CANCELLATION',
  'EXPIRATION',
  'PRODUCT_CHANGE',
  'TRANSFER',
]);

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function readIds(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const ids = value.filter((item): item is string => typeof item === 'string' && item.length > 0);
  return ids.length > 0 ? ids : undefined;
}

function readEvent(body: unknown): RevenueCatWebhookEvent | null {
  if (!isRecord(body) || !isRecord(body.event)) return null;
  const event = body.event;
  return {
    id: typeof event.id === 'string' ? event.id : undefined,
    type: typeof event.type === 'string' ? event.type : undefined,
    app_user_id: typeof event.app_user_id === 'string' ? event.app_user_id : undefined,
    event_timestamp_ms: typeof event.event_timestamp_ms === 'number' ? event.event_timestamp_ms : undefined,
    expiration_at_ms:
      typeof event.expiration_at_ms === 'number' || event.expiration_at_ms === null
        ? event.expiration_at_ms
        : undefined,
    product_id: typeof event.product_id === 'string' ? event.product_id : undefined,
    new_product_id: typeof event.new_product_id === 'string' ? event.new_product_id : undefined,
    transferred_from: readIds(event.transferred_from),
    transferred_to: readIds(event.transferred_to),
    store: typeof event.store === 'string' ? event.store : undefined,
  };
}

function toRow(next: StoredSubscription, event: RevenueCatWebhookEvent): SubscriptionRow {
  return {
    user_id: next.user_id,
    provider: 'revenuecat',
    status: next.status,
    product_id: next.product_id,
    expires_at: next.expires_at,
    last_event_at: next.last_event_at,
    metadata: {
      event_type: event.type ?? null,
      event_id: next.event_id,
      store: event.store ?? null,
    },
  };
}

function pgCode(err: unknown): unknown {
  return typeof err === 'object' && err !== null && 'code' in err ? err.code : undefined;
}

const UNIQUE_VIOLATION = '23505';
// subscriptions.user_id references profiles: the account was deleted.
const FOREIGN_KEY_VIOLATION = '23503';

/** False when a parallel delivery wrote the row first; the caller reloads and retries. */
async function tryWrite(
  store: SubscriptionStore,
  existing: StoredRow | null,
  event: RevenueCatWebhookEvent,
): Promise<boolean> {
  const next = applySubscriptionEvent(existing?.snapshot ?? null, event);
  if (!next) return true;
  if (!existing) return store.insert(toRow(next, event));
  if (next.user_id === existing.snapshot.user_id) {
    await store.update(existing.id, toRow(next, event));
    return true;
  }

  // TRANSFER to another user: move this row, or write the recipient's row and expire this one.
  const recipient = await store.load(next.user_id);
  if (!recipient) {
    try {
      await store.update(existing.id, toRow(next, event));
    } catch (err) {
      if (pgCode(err) === UNIQUE_VIOLATION) return false;
      throw err;
    }
    return true;
  }
  await store.update(recipient.id, toRow(next, event));
  await store.update(
    existing.id,
    toRow(
      {
        user_id: existing.snapshot.user_id,
        status: 'expired',
        product_id: existing.snapshot.product_id,
        expires_at: existing.snapshot.expires_at,
        last_event_at: next.last_event_at,
        event_id: next.event_id,
      },
      event,
    ),
  );
  return true;
}

/**
 * Reloads and reapplies once when a parallel delivery inserted first, so the
 * event-time guard and the field fallbacks see the row that won.
 */
async function writeEvent(store: SubscriptionStore, userId: string, event: RevenueCatWebhookEvent): Promise<void> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (await tryWrite(store, await store.load(userId), event)) return;
  }
  throw new Error('subscription_write_conflict');
}

export async function handleWebhook(req: Request, deps: WebhookDeps): Promise<Response> {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (!isAuthorized(req.headers.get('Authorization'), deps.secret)) {
    return jsonResponse({ error: 'unauthorized' }, 401);
  }

  const log = deps.log ?? console.log;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: 'invalid_payload' }, 400);
  }

  const event = readEvent(body);
  if (!event?.type) {
    return jsonResponse({ error: 'invalid_payload' }, 400);
  }
  if (typeof event.event_timestamp_ms !== 'number') {
    return jsonResponse({ error: 'missing_event_timestamp' }, 400);
  }
  if (!WRITTEN_TYPES.has(event.type)) {
    return jsonResponse({ ok: true, skipped: event.type });
  }
  let appUserId: string | null = null;
  if (event.type !== 'TRANSFER') {
    if (!event.app_user_id) {
      return jsonResponse({ error: 'invalid_payload' }, 400);
    }
    // 200 so RevenueCat stops retrying an id that can never have a row.
    if (!isUuid(event.app_user_id)) {
      log('[billing-webhook] skipped: app_user_id is not a uuid');
      return jsonResponse({ ok: true, skipped: 'non_uuid_app_user_id' });
    }
    appUserId = event.app_user_id;
  }

  try {
    const store = deps.openStore();
    if (!store) {
      return jsonResponse({ error: 'webhook_error' }, 500);
    }

    const userIds = appUserId ? [appUserId] : (event.transferred_from ?? []).filter(isUuid);
    for (const userId of userIds) {
      await writeEvent(store, userId, event);
    }
    return jsonResponse({ ok: true });
  } catch (err) {
    if (pgCode(err) === FOREIGN_KEY_VIOLATION) {
      log('[billing-webhook] skipped: no profile for app_user_id');
      return jsonResponse({ ok: true, skipped: 'unknown_user' });
    }
    console.error('[billing-webhook] write failed', err);
    return jsonResponse({ error: 'webhook_error' }, 500);
  }
}
