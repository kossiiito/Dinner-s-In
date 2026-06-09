/**
 * Lightweight analytics facade. Swap implementation for Segment/Amplitude + Supabase edge ingest.
 */
export function trackEvent(name: string, properties?: Record<string, unknown>): void {
  if (__DEV__) {
    // eslint-disable-next-line no-console
    console.log('[analytics]', name, properties);
  }
}
