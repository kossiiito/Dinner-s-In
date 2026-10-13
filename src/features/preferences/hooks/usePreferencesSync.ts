import { useMutation } from '@tanstack/react-query';
import { useCallback, useEffect } from 'react';

import { useAuthSession } from '@/features/auth/hooks/useAuthSession';
import { formatSupabaseNetworkError, getSupabase } from '@/shared/api/supabase';
import { afterOnboardingHydration, useOnboardingStore } from '@/shared/storage/onboardingStore';

export function usePreferencesSync() {
  const { userId } = useAuthSession();
  const completed = useOnboardingStore((s) => s.completed);
  const prefsSynced = useOnboardingStore((s) => s.prefsSynced);
  const isDirty = useOnboardingStore((s) => s.isDirty);
  const hasHydrated = useOnboardingStore((s) => s.hasHydrated);
  const hydrationFailed = useOnboardingStore((s) => s.hydrationFailed);
  const remoteReconciled = useOnboardingStore((s) => s.remoteReconciled);
  const ownerUserId = useOnboardingStore((s) => s.ownerUserId);
  const getPreferencesPayload = useOnboardingStore((s) => s.getPreferencesPayload);

  const syncMutation = useMutation({
    mutationFn: async () => {
      if (!userId) throw new Error('Not signed in');
      if (!useOnboardingStore.getState().hasHydrated) {
        await new Promise<void>((resolve) => {
          afterOnboardingHydration(() => resolve());
        });
      }
      const local = useOnboardingStore.getState();
      if (local.hydrationFailed) throw new Error('Preferences failed to load on this device');
      if (local.ownerUserId && local.ownerUserId !== userId) {
        throw new Error('Preferences belong to another account');
      }
      try {
        const sb = getSupabase();
        const prefs = getPreferencesPayload();
        const displayName = prefs.displayName.trim();
        const updatedAt = new Date().toISOString();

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
          prefs_json: {
            goals: prefs.goals,
            meal_preferences: prefs.mealPreferences,
            spice_rack: prefs.spiceRack,
          },
          updated_at: updatedAt,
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

        return { savedJson: JSON.stringify(prefs), updatedAt, ownerUserId: userId };
      } catch (error) {
        throw new Error(formatSupabaseNetworkError(error));
      }
    },
    onSuccess: ({ savedJson, updatedAt, ownerUserId: savedFor }) => {
      const latest = JSON.stringify(useOnboardingStore.getState().getPreferencesPayload());
      if (latest === savedJson) {
        useOnboardingStore.setState({
          prefsSynced: true,
          isDirty: false,
          updatedAt,
          ownerUserId: savedFor,
        });
      }
    },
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
    const ownsLocalChanges = !ownerUserId || ownerUserId === userId;
    if (
      userId &&
      hasHydrated &&
      !hydrationFailed &&
      remoteReconciled &&
      completed &&
      (isDirty || !prefsSynced) &&
      ownsLocalChanges &&
      !syncMutation.isPending
    ) {
      void syncMutation.mutate();
    }
    // Retry when a save finishes and local prefs changed while it was in flight.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mutate identity is unstable
  }, [
    userId,
    hasHydrated,
    hydrationFailed,
    remoteReconciled,
    completed,
    isDirty,
    prefsSynced,
    ownerUserId,
    syncMutation.isPending,
  ]);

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
