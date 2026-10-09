import { useMutation } from '@tanstack/react-query';
import { useCallback, useEffect } from 'react';

import { useAuthSession } from '@/features/auth/hooks/useAuthSession';
import { formatSupabaseNetworkError, getSupabase } from '@/shared/api/supabase';
import { useOnboardingStore } from '@/shared/storage/onboardingStore';

export function usePreferencesSync() {
  const { userId } = useAuthSession();
  const completed = useOnboardingStore((s) => s.completed);
  const prefsSynced = useOnboardingStore((s) => s.prefsSynced);
  const setPrefsSynced = useOnboardingStore((s) => s.setPrefsSynced);
  const getPreferencesPayload = useOnboardingStore((s) => s.getPreferencesPayload);

  const syncMutation = useMutation({
    mutationFn: async () => {
      if (!userId) throw new Error('Not signed in');
      try {
        const sb = getSupabase();
        const prefs = getPreferencesPayload();
        const displayName = prefs.displayName.trim();

        const { error: profileError } = await sb
          .from('profiles')
          .update({
            onboarding_completed_at: new Date().toISOString(),
            ...(displayName ? { display_name: displayName } : {}),
          })
          .eq('id', userId);
        if (profileError) throw profileError;

        const { data: existing } = await sb
          .from('preferences')
          .select('id')
          .eq('user_id', userId)
          .maybeSingle();

        const row = {
          user_id: userId,
          diet_tags: prefs.dietTags,
          allergens: prefs.allergens,
          household_size: prefs.householdSize,
          locale: 'bg',
          prefs_json: { goals: prefs.goals, meal_preferences: prefs.mealPreferences },
          updated_at: new Date().toISOString(),
        };

        if (existing?.id) {
          const { error } = await sb
            .from('preferences')
            .update(row)
            .eq('id', existing.id)
            .eq('user_id', userId);
          if (error) throw error;
        } else {
          const { error } = await sb.from('preferences').insert(row);
          if (error) throw error;
        }
      } catch (error) {
        throw new Error(formatSupabaseNetworkError(error));
      }
    },
    onSuccess: () => setPrefsSynced(true),
    onError: (error) => {
      if (__DEV__) {
        console.warn('[preferences-sync]', formatSupabaseNetworkError(error));
      }
    },
  });

  const syncNow = useCallback(async () => {
    await syncMutation.mutateAsync();
  }, [syncMutation]);

  useEffect(() => {
    if (userId && completed && !prefsSynced && !syncMutation.isPending) {
      void syncMutation.mutate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- auto-sync once per login
  }, [userId, completed, prefsSynced]);

  return {
    syncNow,
    isSyncing: syncMutation.isPending,
    error: syncMutation.error,
    prefsSynced,
  };
}

/** Mount once at app root to auto-sync onboarding prefs after login. */
export function PreferencesSyncBootstrap() {
  usePreferencesSync();
  return null;
}
