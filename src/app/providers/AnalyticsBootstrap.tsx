import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { useAuthSession } from '@/features/auth/hooks/useAuthSession';
import { analyticsQueue, track } from '@/shared/analytics/analytics';
import { useAnalyticsConsent } from '@/shared/analytics/useAnalyticsConsent';

const FLUSH_INTERVAL_MS = 30_000;

/**
 * Points the analytics queue at the signed-in account and its opt-in. Any
 * change of account, sign-out or consent withdrawal clears queued events; the
 * queue stays off until this account's consent has loaded as true.
 */
export function AnalyticsBootstrap() {
  const { userId, isLoading } = useAuthSession();
  const owner = isLoading ? null : (userId ?? null);
  const { consent } = useAnalyticsConsent(owner ?? undefined);
  const enabled = owner !== null && consent === true;
  const openedFor = useRef<string | null>(null);

  useEffect(() => {
    analyticsQueue.setIdentity(owner, enabled);
    if (owner === null) openedFor.current = null;
    // One app_open per signed-in session; returns from background add their own.
    if (enabled && owner && openedFor.current !== owner) {
      openedFor.current = owner;
      track({ name: 'app_open', props: {} });
    }
  }, [owner, enabled]);

  useEffect(() => {
    if (!enabled) return;
    const interval = setInterval(() => void analyticsQueue.flush(), FLUSH_INTERVAL_MS);
    let previous = AppState.currentState;
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'background' || next === 'inactive') {
        void analyticsQueue.flush();
      } else if (next === 'active' && previous === 'background') {
        track({ name: 'app_open', props: {} });
      }
      previous = next;
    });
    return () => {
      clearInterval(interval);
      subscription.remove();
    };
  }, [enabled]);

  return null;
}
