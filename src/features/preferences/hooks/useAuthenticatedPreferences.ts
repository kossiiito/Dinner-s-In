import { useEffect, useRef, useState } from 'react';

import { useAuthSession } from '@/features/auth/hooks/useAuthSession';
import { canonicalGoals } from '@/features/onboarding/goals';
import {
  normalizeStoredPreferences,
  storedPreferencesDiffer,
  type MealPreferences,
} from '@/features/preferences/mealPreferences';
import { formatSupabaseNetworkError, getSupabase } from '@/shared/api/supabase';
import { knownSpiceIds } from '@/shared/constants/spices';
import { useOnboardingStore } from '@/shared/storage/onboardingStore';

type PreferencesRow = {
  diet_tags: string[] | null;
  allergens: string[] | null;
  household_size: number | null;
  prefs_json: { goals?: unknown; meal_preferences?: unknown; spice_rack?: unknown } | null;
  updated_at: string | null;
};

type PreferencesBundle = {
  onboardingCompletedAt: string | null;
  saved: PreferencesRow | null;
};

export type PreferencesReconcileResult = {
  status: 'ready' | 'needs_onboarding';
  stale: boolean;
};

const PREFERENCE_COLUMNS = 'diet_tags, allergens, household_size, prefs_json, updated_at';

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

function applyNormalizedPreferences(
  dietTags: readonly string[],
  mealPreferences: unknown,
  householdSize: number,
): { dietTags: string[]; mealPreferences: MealPreferences; householdSize: number; changed: boolean } {
  return {
    ...normalizeStoredPreferences(dietTags, mealPreferences, householdSize),
    changed: storedPreferencesDiffer(dietTags, mealPreferences, householdSize),
  };
}

function serverVersion(value: string | null | undefined): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

/**
 * Dirty local edits win only when they were based on the row we just read.
 * A missing or different base means another device moved the row.
 */
function localEditsWin(
  local: { isDirty: boolean; ownerUserId: string | null; remoteUpdatedAt: string | null },
  userId: string,
  remoteUpdatedAt: string | null,
): boolean {
  if (!local.isDirty) return false;
  if (local.ownerUserId && local.ownerUserId !== userId) return false;
  if (!remoteUpdatedAt) return false;
  return local.remoteUpdatedAt === remoteUpdatedAt;
}

export function markPreferencesLoadFailed(): void {
  useOnboardingStore.setState({
    preferencesLoadFailed: true,
    remoteReconciled: false,
  });
}

function commitRemoteRow(
  userId: string,
  saved: PreferencesRow,
  replaceLocal: boolean,
): void {
  const json = saved.prefs_json ?? {};
  const normalized = applyNormalizedPreferences(
    stringArray(saved.diet_tags),
    json.meal_preferences,
    saved.household_size ?? 2,
  );
  const remoteUpdatedAt = serverVersion(saved.updated_at);
  useOnboardingStore.setState({
    dietTags: normalized.dietTags,
    allergens: stringArray(saved.allergens),
    householdSize: normalized.householdSize,
    goals: canonicalGoals(json.goals),
    mealPreferences: normalized.mealPreferences,
    spiceRack: knownSpiceIds(stringArray(json.spice_rack)),
    completed: true,
    prefsSynced: replaceLocal ? true : !normalized.changed,
    isDirty: replaceLocal ? false : normalized.changed,
    updatedAt: !replaceLocal && normalized.changed ? new Date().toISOString() : remoteUpdatedAt,
    remoteUpdatedAt,
    ownerUserId: userId,
    remoteReconciled: true,
    preferencesLoadFailed: false,
    preferencesStaleNotice: replaceLocal,
  });
}

/** Fetches the profile flag and preferences row. Does not touch the store. */
export async function fetchPreferencesBundle(userId: string): Promise<PreferencesBundle> {
  const sb = getSupabase();
  const [{ data: profile, error: profileError }, { data: saved, error: preferencesError }] = await Promise.all([
    sb.from('profiles').select('onboarding_completed_at').eq('id', userId).maybeSingle<{ onboarding_completed_at: string | null }>(),
    sb.from('preferences').select(PREFERENCE_COLUMNS).eq('user_id', userId).maybeSingle<PreferencesRow>(),
  ]);
  if (profileError) throw profileError;
  if (preferencesError) throw preferencesError;
  return { onboardingCompletedAt: profile?.onboarding_completed_at ?? null, saved };
}

/**
 * Applies a fetched bundle. Dirty local data is kept only when its base equals
 * the server `updated_at`. Otherwise the server row becomes the new base and
 * nothing is merged back.
 */
export function applyPreferencesBundle(userId: string, bundle: PreferencesBundle): PreferencesReconcileResult {
  const saved = bundle.saved;
  const nextStatus = bundle.onboardingCompletedAt || saved ? 'ready' : 'needs_onboarding';
  const local = useOnboardingStore.getState();

  if (!saved) {
    const pushUnsynced = local.completed && !local.prefsSynced && !local.hydrationFailed;
    useOnboardingStore.setState({
      ownerUserId: userId,
      remoteReconciled: true,
      preferencesLoadFailed: false,
      preferencesStaleNotice: false,
      remoteUpdatedAt: null,
      ...(pushUnsynced ? { isDirty: true, updatedAt: local.updatedAt ?? new Date().toISOString() } : {}),
    });
    return { status: nextStatus, stale: false };
  }

  const remoteUpdatedAt = serverVersion(saved.updated_at);
  const sameOwner = !local.ownerUserId || local.ownerUserId === userId;
  const stale = sameOwner && local.isDirty && !localEditsWin(local, userId, remoteUpdatedAt);

  if (!stale && localEditsWin(local, userId, remoteUpdatedAt)) {
    const normalized = applyNormalizedPreferences(local.dietTags, local.mealPreferences, local.householdSize);
    useOnboardingStore.setState({
      dietTags: normalized.dietTags,
      mealPreferences: normalized.mealPreferences,
      householdSize: normalized.householdSize,
      isDirty: true,
      prefsSynced: false,
      ownerUserId: userId,
      remoteReconciled: true,
      preferencesLoadFailed: false,
      preferencesStaleNotice: false,
      remoteUpdatedAt,
      ...(nextStatus === 'ready' ? { completed: true } : {}),
    });
    return { status: nextStatus, stale: false };
  }

  commitRemoteRow(userId, saved, stale);
  return { status: nextStatus, stale };
}

export async function reconcilePreferences(userId: string): Promise<PreferencesReconcileResult> {
  const bundle = await fetchPreferencesBundle(userId);
  return applyPreferencesBundle(userId, bundle);
}

/** Loads the current row after a rejected write and stores it as the new base. */
export async function adoptRemotePreferences(userId: string): Promise<boolean> {
  const sb = getSupabase();
  const { data, error } = await sb
    .from('preferences')
    .select(PREFERENCE_COLUMNS)
    .eq('user_id', userId)
    .maybeSingle<PreferencesRow>();
  if (error) throw error;
  if (!data) return false;
  commitRemoteRow(userId, data, true);
  return true;
}

/**
 * Authenticated onboarding is decided from server state, never from the
 * device-global onboarding flag. Existing profiles with a completion timestamp
 * are considered complete even if an older client did not save a preferences row.
 */
export function useAuthenticatedPreferences() {
  const { userId } = useAuthSession();
  const completed = useOnboardingStore((s) => s.completed);
  const hasHydrated = useOnboardingStore((s) => s.hasHydrated);
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'needs_onboarding' | 'error'>('idle');
  // A persisted completed flag from another account must not skip onboarding.
  // Only a false -> true transition after this session already showed the flow does.
  const sawIncomplete = useRef(false);

  useEffect(() => {
    sawIncomplete.current = false;
  }, [userId]);

  useEffect(() => {
    if (status === 'needs_onboarding' && !completed) {
      sawIncomplete.current = true;
    }
    if (status === 'needs_onboarding' && completed && sawIncomplete.current) {
      setStatus('ready');
    }
  }, [status, completed]);

  useEffect(() => {
    if (!userId) {
      setStatus('idle');
      useOnboardingStore.setState({
        preferencesLoadFailed: false,
        remoteReconciled: false,
        preferencesStaleNotice: false,
      });
      return;
    }
    if (!hasHydrated) return;

    let cancelled = false;
    setStatus('loading');

    void (async () => {
      try {
        const bundle = await fetchPreferencesBundle(userId);
        if (cancelled) return;
        const result = applyPreferencesBundle(userId, bundle);
        if (cancelled) return;
        setStatus(result.status);
      } catch (error) {
        if (!cancelled) {
          console.warn('[preferences-load]', formatSupabaseNetworkError(error));
          markPreferencesLoadFailed();
          setStatus('error');
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [userId, hasHydrated]);

  return { status, isLoading: status === 'loading' || status === 'idle' };
}
