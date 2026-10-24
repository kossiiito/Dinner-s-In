/**
 * RevenueCat webhook → mirror subscription state in `subscriptions`.
 * A write lands only when event_timestamp_ms is newer than last_event_at.
 */
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'jsr:@supabase/supabase-js@2';

import {
  applySubscriptionEvent,
  type RevenueCatWebhookEvent,
  type StoredSubscription,
} from './applySubscriptionEvent.ts';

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

function readEventId(metadata: unknown): string | null {
  if (!isRecord(metadata)) return null;
  return typeof metadata.event_id === 'string' ? metadata.event_id : null;
}

type ExistingRow = { id: string; snapshot: StoredSubscription };

function readExisting(data: unknown): ExistingRow | null {
  if (!isRecord(data) || typeof data.id !== 'string' || typeof data.user_id !== 'string') return null;
  return {
    id: data.id,
    snapshot: {
      user_id: data.user_id,
      status: typeof data.status === 'string' ? data.status : 'unknown',
      product_id: typeof data.product_id === 'string' ? data.product_id : null,
      expires_at: typeof data.expires_at === 'string' ? data.expires_at : null,
      last_event_at: typeof data.last_event_at === 'string' ? data.last_event_at : null,
      event_id: readEventId(data.metadata),
    },
  };
}

type Admin = ReturnType<typeof createClient>;

async function loadSubscription(admin: Admin, userId: string): Promise<ExistingRow | null> {
  const { data, error } = await admin
    .from('subscriptions')
    .select('id, user_id, status, product_id, expires_at, last_event_at, metadata')
    .eq('user_id', userId)
    .eq('provider', 'revenuecat')
    .maybeSingle();
  if (error) throw error;
  return readExisting(data);
}

async function persistSubscription(
  admin: Admin,
  existingId: string | null,
  next: StoredSubscription,
  event: RevenueCatWebhookEvent,
): Promise<void> {
  const row = {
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

  if (!existingId) {
    const { error } = await admin.from('subscriptions').insert(row);
    if (error) throw error;
    return;
  }

  // Quoted because PostgREST reserves ":" and ".". The predicate uses this
  // event's time, so a slower parallel write of an older event matches zero rows.
  const { error } = await admin
    .from('subscriptions')
    .update(row)
    .eq('id', existingId)
    .or(`last_event_at.is.null,last_event_at.lt."${next.last_event_at}"`);
  if (error) throw error;
}

async function writeEvent(admin: Admin, existing: ExistingRow | null, event: RevenueCatWebhookEvent): Promise<void> {
  const next = applySubscriptionEvent(existing?.snapshot ?? null, event);
  if (!next) return;
  if (!existing || next.user_id === existing.snapshot.user_id) {
    await persistSubscription(admin, existing?.id ?? null, next, event);
    return;
  }

  const recipient = await loadSubscription(admin, next.user_id);
  if (!recipient) {
    await persistSubscription(admin, existing.id, next, event);
    return;
  }

  await persistSubscription(admin, recipient.id, next, event);
  await persistSubscription(
    admin,
    existing.id,
    {
      user_id: existing.snapshot.user_id,
      status: 'expired',
      product_id: existing.snapshot.product_id,
      expires_at: existing.snapshot.expires_at,
      last_event_at: next.last_event_at,
      event_id: next.event_id,
    },
    event,
  );
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const secret = Deno.env.get('REVENUECAT_WEBHOOK_SECRET');
  const authHeader = req.headers.get('Authorization');
  if (!secret || authHeader !== `Bearer ${secret}`) {
    return jsonResponse({ error: 'unauthorized' }, 401);
  }

  try {
    const event = readEvent(await req.json());
    if (!event?.type) {
      return jsonResponse({ error: 'invalid_payload' }, 400);
    }
    if (typeof event.event_timestamp_ms !== 'number') {
      return jsonResponse({ error: 'missing_event_timestamp' }, 400);
    }
    if (!WRITTEN_TYPES.has(event.type)) {
      return jsonResponse({ ok: true, skipped: event.type });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse({ error: 'webhook_error' }, 500);
    }
    const admin = createClient(supabaseUrl, serviceRoleKey);

    if (event.type === 'TRANSFER') {
      for (const sourceId of event.transferred_from ?? []) {
        const existing = await loadSubscription(admin, sourceId);
        await writeEvent(admin, existing, event);
      }
      return jsonResponse({ ok: true });
    }

    if (!event.app_user_id) {
      return jsonResponse({ error: 'invalid_payload' }, 400);
    }

    const existing = await loadSubscription(admin, event.app_user_id);
    await writeEvent(admin, existing, event);
    return jsonResponse({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'webhook_error';
    return jsonResponse({ error: message }, 500);
  }
});
