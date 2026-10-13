import { useEffect, useRef, useState } from 'react';

import { useAuthSession } from '@/features/auth/hooks/useAuthSession';
import { canonicalGoals, goalsAreCustomized } from '@/features/onboarding/goals';
import {
  DEFAULT_MEAL_PREFERENCES,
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

function timestampMs(value: string | null | undefined): number | null {
  if (!value) return null;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? null : ms;
}

function hasUnsyncedLocalPreferences(local: {
  prefsSynced: boolean;
  allergens: string[];
  dietTags: string[];
  spiceRack: string[];
  goals: string[];
  householdSize: number;
  mealPreferences: MealPreferences;
}): boolean {
  if (local.prefsSynced) return false;
  if (local.spiceRack.length > 0 || local.allergens.length > 0 || local.dietTags.length > 0) return true;
  if (local.householdSize !== 2) return true;
  if (goalsAreCustomized(local.goals)) return true;
  return JSON.stringify(local.mealPreferences) !== JSON.stringify(DEFAULT_MEAL_PREFERENCES);
}

/**
 * Local spice rack, allergens, and other unsaved edits win over a remote row.
 * A newer local updatedAt also wins so a fetch cannot roll back an edit that
 * already landed in storage but has not been acknowledged by the server.
 */
function localEditsWin(
  local: {
    isDirty: boolean;
    prefsSynced: boolean;
    updatedAt: string | null;
    ownerUserId: string | null;
    allergens: string[];
    dietTags: string[];
    spiceRack: string[];
    goals: string[];
    householdSize: number;
    mealPreferences: MealPreferences;
  },
  userId: string,
  remoteUpdatedAt: string | null,
): boolean {
  if (local.ownerUserId && local.ownerUserId !== userId) return false;
  if (local.isDirty) return true;
  const localMs = timestampMs(local.updatedAt);
  const remoteMs = timestampMs(remoteUpdatedAt);
  if (localMs != null && remoteMs != null && localMs > remoteMs) return true;
  if (!local.prefsSynced && (local.ownerUserId === userId || hasUnsyncedLocalPreferences(local))) return true;
  return false;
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
      useOnboardingStore.setState({ preferencesLoadFailed: false });
      return;
    }
    if (!hasHydrated) return;

    let cancelled = false;
    setStatus('loading');

    void (async () => {
      try {
        const sb = getSupabase();
        const [{ data: profile, error: profileError }, { data: saved, error: preferencesError }] =
          await Promise.all([
            sb.from('profiles').select('onboarding_completed_at').eq('id', userId).maybeSingle(),
            sb
              .from('preferences')
              .select('diet_tags, allergens, household_size, prefs_json, updated_at')
              .eq('user_id', userId)
              .maybeSingle<PreferencesRow>(),
          ]);
        if (profileError) throw profileError;
        if (preferencesError) throw preferencesError;
        if (cancelled) return;

        useOnboardingStore.setState({ preferencesLoadFailed: false });
        const nextStatus = profile?.onboarding_completed_at || saved ? 'ready' : 'needs_onboarding';
        const local = useOnboardingStore.getState();

        if (saved && localEditsWin(local, userId, saved.updated_at)) {
          const normalized = applyNormalizedPreferences(local.dietTags, local.mealPreferences, local.householdSize);
          useOnboardingStore.setState({
            dietTags: normalized.dietTags,
            mealPreferences: normalized.mealPreferences,
            householdSize: normalized.householdSize,
            isDirty: true,
            prefsSynced: false,
            ownerUserId: userId,
            remoteReconciled: true,
            updatedAt: local.updatedAt ?? new Date().toISOString(),
            ...(nextStatus === 'ready' ? { completed: true } : {}),
          });
          setStatus(nextStatus);
          return;
        }

        if (saved) {
          const json = saved.prefs_json ?? {};
          const normalized = applyNormalizedPreferences(
            stringArray(saved.diet_tags),
            json.meal_preferences,
            saved.household_size ?? 2,
          );
          useOnboardingStore.setState({
            dietTags: normalized.dietTags,
            allergens: stringArray(saved.allergens),
            householdSize: normalized.householdSize,
            goals: canonicalGoals(json.goals),
            mealPreferences: normalized.mealPreferences,
            spiceRack: knownSpiceIds(stringArray(json.spice_rack)),
            completed: true,
            prefsSynced: !normalized.changed,
            isDirty: normalized.changed,
            updatedAt: normalized.changed ? new Date().toISOString() : saved.updated_at,
            ownerUserId: userId,
            remoteReconciled: true,
          });
        } else if (local.completed && !local.prefsSynced && !local.hydrationFailed) {
          useOnboardingStore.setState({
            isDirty: true,
            ownerUserId: userId,
            remoteReconciled: true,
            updatedAt: local.updatedAt ?? new Date().toISOString(),
          });
        } else {
          useOnboardingStore.setState({ ownerUserId: userId, remoteReconciled: true });
        }

        setStatus(nextStatus);
      } catch (error) {
        if (!cancelled) {
          console.warn('[preferences-load]', formatSupabaseNetworkError(error));
          const local = useOnboardingStore.getState();
          useOnboardingStore.setState({
            preferencesLoadFailed: true,
            remoteReconciled: true,
            ...(local.isDirty ? { prefsSynced: false, ownerUserId: userId } : {}),
          });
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
