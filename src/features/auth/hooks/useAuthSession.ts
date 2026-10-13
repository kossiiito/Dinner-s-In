import type { Session, User } from '@supabase/supabase-js';
import { useCallback, useEffect, useState } from 'react';

import {
  clearLastActiveAt,
  signOutIfIdle,
  startSessionIdleAppStateListener,
  touchLastActiveAt,
} from '@/features/auth/sessionIdle';
import {
  clearPasswordRecoveryPending,
  isPasswordRecoveryPending,
} from '@/features/auth/hooks/useAuthActions';
import { clearAuthScopedState } from '@/features/auth/authScopedState';
import { useGettingStartedStore } from '@/features/home/state/gettingStartedStore';
import { formatSupabaseNetworkError, getSupabase } from '@/shared/api/supabase';
import { afterOnboardingHydration, useOnboardingStore } from '@/shared/storage/onboardingStore';

let observedUserId: string | null | undefined;

function wasRecentlyCreated(user: User): boolean {
  const createdAt = Date.parse(user.created_at);
  if (!Number.isFinite(createdAt)) return false;
  const ageMs = Date.now() - createdAt;
  return ageMs >= 0 && ageMs <= 15 * 60 * 1000;
}

function reconcileAuthScopedState(user: User | null): void {
  afterOnboardingHydration(() => {
    const userId = user?.id ?? null;
    if (observedUserId === userId) return;
    const previous = observedUserId;
    observedUserId = userId;
    const { ownerUserId, hydrationFailed } = useOnboardingStore.getState();
    // The first resolve of a restored session is not an account switch.
    // Wiping here used to drop unsynced spice rack and allergen edits
    // before the remote merge could see them.
    const keepPreferences =
      !hydrationFailed && previous === undefined && (ownerUserId == null || ownerUserId === userId);
    clearAuthScopedState({ keepPreferences });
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
  signOut: () => Promise<void>;
};

export function useAuthSession(): AuthSessionState {
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(false);

  useEffect(() => {
    const sb = getSupabase();
    let cancelled = false;
    let readyForAuthEvents = false;

    startSessionIdleAppStateListener();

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
      subscription.unsubscribe();
    };
  }, []);

  const finishPasswordRecovery = useCallback(() => {
    clearPasswordRecoveryPending();
    setIsPasswordRecovery(false);
  }, []);

  const signOut = async () => {
    const sb = getSupabase();
    try {
      await sb.auth.signOut();
    } catch (error) {
      console.warn('[auth] signOut failed', formatSupabaseNetworkError(error));
    }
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
