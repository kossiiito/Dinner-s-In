import type { Session, User } from '@supabase/supabase-js';
import { useCallback, useEffect, useState } from 'react';

import {
  clearLastActiveAt,
  signOutIfIdle,
  signOutLocalSession,
  startSessionIdleAppStateListener,
  touchLastActiveAt,
} from '@/features/auth/sessionIdle';
import {
  clearPasswordRecoveryPending,
  isPasswordRecoveryPending,
} from '@/features/auth/hooks/useAuthActions';
import {
  clearAuthScopedState,
  consumeAuthUserTransition,
  reconcilePersistedAccountStores,
} from '@/features/auth/authScopedState';
import { useGettingStartedStore } from '@/features/home/state/gettingStartedStore';
import { formatSupabaseNetworkError, getSupabase } from '@/shared/api/supabase';
import { bg } from '@/shared/i18n/strings';
import { afterOnboardingHydration, useOnboardingStore } from '@/shared/storage/onboardingStore';

function wasRecentlyCreated(user: User): boolean {
  const createdAt = Date.parse(user.created_at);
  if (!Number.isFinite(createdAt)) return false;
  const ageMs = Date.now() - createdAt;
  return ageMs >= 0 && ageMs <= 15 * 60 * 1000;
}

export function reconcileAuthScopedState(user: User | null): void {
  afterOnboardingHydration(() => {
    const userId = user?.id ?? null;
    const transition = consumeAuthUserTransition(userId);
    if (!transition.changed) return;
    const { ownerUserId, hydrationFailed } = useOnboardingStore.getState();
    // The first resolve of a restored session is not an account switch.
    // Wiping here used to drop unsynced spice rack and allergen edits
    // before the remote merge could see them.
    const keepPreferences =
      !hydrationFailed &&
      transition.previous === undefined &&
      (ownerUserId == null || ownerUserId === userId);
    clearAuthScopedState({ keepPreferences });
    // Each account store waits for its own hydration. Onboarding owner rules
    // stay in the preferences flow.
    reconcilePersistedAccountStores(userId, transition.previous);
    useGettingStartedStore
      .getState()
      .setCurrentUser(userId, user ? wasRecentlyCreated(user) : false);
  });
}

type AuthSessionState = {
  session: Session | null;
  user: User | null;
  userId: string | undefined;
  isLoading: boolean;
  isPasswordRecovery: boolean;
  finishPasswordRecovery: () => void;
  signOut: () => Promise<string | null>;
};

export function useAuthSession(): AuthSessionState {
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(false);

  useEffect(() => {
    const sb = getSupabase();
    let cancelled = false;
    let readyForAuthEvents = false;

    const onIdleSignedOut = () => {
      if (cancelled) return;
      reconcileAuthScopedState(null);
      setSession(null);
    };
    startSessionIdleAppStateListener(onIdleSignedOut);

    const {
      data: { subscription },
    } = sb.auth.onAuthStateChange((event, nextSession) => {
      if (!readyForAuthEvents) return;
      setSession(nextSession);
      reconcileAuthScopedState(nextSession?.user ?? null);
      if (event === 'PASSWORD_RECOVERY' || isPasswordRecoveryPending()) {
        setIsPasswordRecovery(true);
      }
      setIsLoading(false);
      // Only user-facing activity should extend the idle window — not token refresh.
      if (event === 'SIGNED_IN') {
        void touchLastActiveAt();
      } else if (event === 'SIGNED_OUT') {
        void clearLastActiveAt();
        setIsPasswordRecovery(false);
        clearPasswordRecoveryPending();
      }
    });

    void (async () => {
      try {
        const idleSignedOut = await signOutIfIdle();
        if (cancelled) return;
        if (idleSignedOut) {
          reconcileAuthScopedState(null);
          setSession(null);
          return;
        }

        const { data } = await sb.auth.getSession();
        if (cancelled) return;
        reconcileAuthScopedState(data.session?.user ?? null);
        setSession(data.session);
        if (data.session) {
          await touchLastActiveAt();
          if (isPasswordRecoveryPending()) setIsPasswordRecovery(true);
        }
      } catch (error: unknown) {
        console.warn('[auth]', formatSupabaseNetworkError(error));
        if (cancelled) return;
        reconcileAuthScopedState(null);
        setSession(null);
      } finally {
        readyForAuthEvents = true;
        if (!cancelled) setIsLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      startSessionIdleAppStateListener(null);
      subscription.unsubscribe();
    };
  }, []);

  const finishPasswordRecovery = useCallback(() => {
    clearPasswordRecoveryPending();
    setIsPasswordRecovery(false);
  }, []);

  const signOut = async (): Promise<string | null> => {
    const outcome = await signOutLocalSession();
    if (outcome === 'unchanged') return null;
    setSession(null);
    reconcileAuthScopedState(null);
    return outcome === 'offline' ? bg.settings.signedOutOffline : null;
  };

  return {
    session,
    user: session?.user ?? null,
    userId: session?.user?.id,
    isLoading,
    isPasswordRecovery,
    finishPasswordRecovery,
    signOut,
  };
}
