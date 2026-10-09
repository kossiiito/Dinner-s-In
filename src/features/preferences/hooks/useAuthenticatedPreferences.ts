import { useEffect, useRef, useState } from 'react';

import { useAuthSession } from '@/features/auth/hooks/useAuthSession';
import type { MealPreferences } from '@/features/preferences/mealPreferences';
import { formatSupabaseNetworkError, getSupabase } from '@/shared/api/supabase';
import { useOnboardingStore } from '@/shared/storage/onboardingStore';

type PreferencesRow = {
  diet_tags: string[] | null;
  allergens: string[] | null;
  household_size: number | null;
  prefs_json: { goals?: unknown; meal_preferences?: unknown } | null;
};

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

function mealPreferences(value: unknown): MealPreferences {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return value as MealPreferences;
}

/**
 * Authenticated onboarding is decided from server state, never from the
 * device-global onboarding flag. Existing profiles with a completion timestamp
 * are considered complete even if an older client did not save a preferences row.
 */
export function useAuthenticatedPreferences() {
  const { userId } = useAuthSession();
  const completed = useOnboardingStore((s) => s.completed);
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
      return;
    }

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
              .select('diet_tags, allergens, household_size, prefs_json')
              .eq('user_id', userId)
              .maybeSingle<PreferencesRow>(),
          ]);
        if (profileError) throw profileError;
        if (preferencesError) throw preferencesError;
        if (cancelled) return;

        if (saved) {
          const json = saved.prefs_json ?? {};
          useOnboardingStore.setState({
            dietTags: stringArray(saved.diet_tags),
            allergens: stringArray(saved.allergens),
            householdSize: saved.household_size ?? 2,
            goals: stringArray(json.goals),
            mealPreferences: mealPreferences(json.meal_preferences),
            completed: true,
            prefsSynced: true,
          });
        }

        setStatus(profile?.onboarding_completed_at || saved ? 'ready' : 'needs_onboarding');
      } catch (error) {
        if (!cancelled) {
          console.warn('[preferences-load]', formatSupabaseNetworkError(error));
          setStatus('error');
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [userId]);

  return { status, isLoading: status === 'loading' || status === 'idle' };
}
