import { getSupabase } from '@/shared/api/supabase';

import { createAnalyticsQueue } from './analyticsQueue';
import type { AnalyticsEvent } from './events';

/**
 * Sends one batch to the `track_events` RPC, which takes the user from the JWT
 * and stores nothing unless the account opted in.
 */
export async function sendAnalyticsBatch(userId: string, events: readonly AnalyticsEvent[]): Promise<void> {
  const sb = getSupabase();
  const {
    data: { session },
  } = await sb.auth.getSession();
  // Auth can switch accounts before AnalyticsBootstrap updates the queue
  // identity; the JWT would then attribute these events to the new account.
  if (session?.user.id !== userId) return;
  const { error } = await sb.rpc('track_events', { p_events: events });
  if (error) throw new Error('analytics_send_failed');
}

/** App-wide queue. AnalyticsBootstrap sets its identity and drives flushing. */
export const analyticsQueue = createAnalyticsQueue({ send: sendAnalyticsBatch });

/** Records a product event. A no-op unless a signed-in account has opted in. */
export function track(event: AnalyticsEvent): void {
  analyticsQueue.track(event);
}
