import type { Breadcrumb, ErrorEvent } from '@sentry/react-native';
import type React from 'react';

import { env } from '@/shared/api/env';
import { isExpoGo } from '@/shared/platform/expoRuntime';

type SentryModule = typeof import('@sentry/react-native');

let sentry: SentryModule | null = null;
let initialized = false;

/**
 * Crash/ANR capture needs the RNSentry native module, which is missing in Expo
 * Go, so the SDK is required lazily and behind a try/catch — a monitoring
 * dependency must never be the reason the app fails to boot.
 */
function loadSentry(): SentryModule | null {
  if (sentry) return sentry;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    sentry = require('@sentry/react-native') as SentryModule;
    return sentry;
  } catch {
    return null;
  }
}

/**
 * Reporting stays off until a DSN is configured. Dev builds additionally need
 * an explicit opt-in so local stack traces don't pollute production issues or
 * eat the event quota.
 */
function shouldReport(): boolean {
  if (!env.sentryDsn) return false;
  if (isExpoGo()) return false;
  if (__DEV__ && !env.sentryEnableInDev) return false;
  return true;
}

/**
 * Contexts the Sentry SDK populates itself. Anything else on an event was put
 * there by app code and may carry profile data, so it is dropped.
 */
const SAFE_CONTEXT_KEYS = new Set([
  'app',
  'device',
  'os',
  'culture',
  'runtime',
  'trace',
  'react_native_context',
]);

/**
 * Breadcrumb categories whose `data` the SDK generates and which contain only
 * request/route metadata — never a response or state payload.
 */
const SAFE_BREADCRUMB_DATA_CATEGORIES = new Set([
  'navigation',
  'xhr',
  'fetch',
  'http',
  'touch',
  'ui.click',
]);

/**
 * This app stores health data (weight, height, macro targets) and children's
 * profiles. Rather than pattern-matching for sensitive values — where one
 * missed field leaks — every event slot that can hold an app payload is
 * removed, leaving the stack trace and device metadata that make a crash
 * actionable.
 */
function scrubEvent(event: ErrorEvent): ErrorEvent {
  // The Supabase user id is a pseudonymous UUID and is worth keeping so issues
  // can be counted per user; email, username and IP are not.
  if (event.user?.id) {
    event.user = { id: String(event.user.id) };
  } else {
    delete event.user;
  }

  delete event.extra;
  delete event.request;

  if (event.contexts) {
    for (const key of Object.keys(event.contexts)) {
      if (!SAFE_CONTEXT_KEYS.has(key)) {
        delete event.contexts[key];
      }
    }
  }

  return event;
}

function scrubBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb | null {
  // Console arguments are arbitrary: a single `console.log` of a nutrition
  // profile would ship health data, so these are dropped wholesale.
  if (breadcrumb.category === 'console') return null;

  if (breadcrumb.data && !SAFE_BREADCRUMB_DATA_CATEGORIES.has(breadcrumb.category ?? '')) {
    delete breadcrumb.data;
  }

  return breadcrumb;
}

/**
 * Call as early as possible in the entry point so startup crashes are caught.
 * Safe to call when unconfigured — it simply does nothing.
 */
export function initCrashReporting(): void {
  if (initialized || !shouldReport()) return;

  const Sentry = loadSentry();
  if (!Sentry) return;

  try {
    Sentry.init({
      dsn: env.sentryDsn,
      environment: __DEV__ ? 'development' : 'production',
      // Explicit rather than relying on the default: no IP address, no
      // device-derived identifiers.
      sendDefaultPii: false,
      // Screenshots and view hierarchies would render weight, macros and child
      // profiles straight into the issue. Off by default, pinned here so a
      // future SDK default change cannot silently enable them.
      attachScreenshot: false,
      attachViewHierarchy: false,
      // Request bodies and URLs add little for a crash triage and risk leaking
      // query filters.
      enableCaptureFailedRequests: false,
      // Crashes and ANRs are always captured; only performance traces are
      // sampled, kept low to stay inside the free quota.
      tracesSampleRate: __DEV__ ? 1.0 : 0.1,
      enableAutoSessionTracking: true,
      beforeSend: scrubEvent,
      beforeBreadcrumb: scrubBreadcrumb,
    });
    initialized = true;
  } catch (error) {
    if (__DEV__) {
      console.warn('[monitoring] Sentry init failed', error);
    }
  }
}

/**
 * Wraps the root component so the SDK can measure app start and attach the
 * touch/profiler boundaries. Returns the component untouched when reporting is
 * disabled, so Expo Go and DSN-less builds render an identical tree.
 */
export function withCrashReporting<P extends Record<string, unknown>>(
  RootComponent: React.ComponentType<P>,
): React.ComponentType<P> {
  if (!initialized || !sentry) return RootComponent;
  return sentry.wrap(RootComponent);
}

/**
 * Reports a render error caught by an error boundary. React does not rethrow
 * caught errors, so the SDK's global handler never sees them. The event goes
 * through `beforeSend` like any other, and the component stack is not attached
 * because the scrubber drops custom contexts anyway.
 */
export function reportRenderError(error: unknown): void {
  if (!initialized || !sentry) return;
  sentry.captureException(error);
}

/** Attaches a non-PII breadcrumb. No-op unless reporting is active. */
export function addCrashBreadcrumb(breadcrumb: Breadcrumb): void {
  if (!initialized || !sentry) return;
  sentry.addBreadcrumb(breadcrumb);
}
