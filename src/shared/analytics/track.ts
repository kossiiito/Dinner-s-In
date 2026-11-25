import { addCrashBreadcrumb } from '@/shared/monitoring/sentry';

/**
 * Crash-breadcrumb facade only. Product analytics go through `track()` in
 * ./analytics, which is typed, opt-in and server-validated.
 *
 * Events are also mirrored into Sentry as breadcrumbs: these calls already mark
 * the user's intent at each step, which is exactly the trail needed to
 * reconstruct a crash. Only the event name is forwarded — `properties` carry
 * user content (ingredient names today, potentially more later) and stay on the
 * device. This deliberately does not become the analytics transport; Sentry
 * breadcrumbs are attached to crashes only, never sent on their own.
 */
export function trackEvent(name: string, properties?: Record<string, unknown>): void {
  addCrashBreadcrumb({ category: 'app.action', message: name, level: 'info' });

  if (__DEV__) {
    // eslint-disable-next-line no-console
    console.log('[analytics]', name, properties);
  }
}
