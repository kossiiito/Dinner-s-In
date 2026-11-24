/** PostgREST-backed SubscriptionStore for the RevenueCat row of each user. */
import type { createClient } from 'jsr:@supabase/supabase-js@2';

import type { StoredRow, SubscriptionRow, SubscriptionStore } from './handler.ts';

type Admin = ReturnType<typeof createClient>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function readEventId(metadata: unknown): string | null {
  if (!isRecord(metadata)) return null;
  return typeof metadata.event_id === 'string' ? metadata.event_id : null;
}

function readStored(data: unknown): StoredRow | null {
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

export function createSubscriptionStore(admin: Admin): SubscriptionStore {
  return {
    async load(userId) {
      // subscriptions_user_provider_unique guarantees at most one row.
      const { data, error } = await admin
        .from('subscriptions')
        .select('id, user_id, status, product_id, expires_at, last_event_at, metadata')
        .eq('user_id', userId)
        .eq('provider', 'revenuecat')
        .maybeSingle();
      if (error) throw error;
      return readStored(data);
    },

    async insert(row) {
      // ON CONFLICT DO NOTHING: the caller reloads and reapplies, so an older
      // event never overwrites a row a parallel delivery wrote first.
      const { data, error } = await admin
        .from('subscriptions')
        .upsert(row, { onConflict: 'user_id,provider', ignoreDuplicates: true })
        .select('id');
      if (error) throw error;
      return Array.isArray(data) && data.length > 0;
    },

    async update(id, row: SubscriptionRow) {
      // Quoted because PostgREST reserves ":" and ".". The predicate uses this
      // event's time, so a slower parallel write of an older event matches zero rows.
      const { error } = await admin
        .from('subscriptions')
        .update(row)
        .eq('id', id)
        .or(`last_event_at.is.null,last_event_at.lt."${row.last_event_at}"`);
      if (error) throw error;
    },
  };
}
