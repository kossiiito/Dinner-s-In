import { useMutation } from '@tanstack/react-query';
import { useCallback, useEffect } from 'react';

import { useAuthSession } from '@/features/auth/hooks/useAuthSession';
import {
  adoptRemotePreferences,
  markPreferencesLoadFailed,
  reconcilePreferences,
} from '@/features/preferences/hooks/useAuthenticatedPreferences';
import { formatSupabaseNetworkError, getSupabase } from '@/shared/api/supabase';
import { bg } from '@/shared/i18n/strings';
import { afterOnboardingHydration, useOnboardingStore, type OnboardingPreferences } from '@/shared/storage/onboardingStore';

export type PreferencesSyncResult =
  | { outcome: 'saved'; savedJson: string; remoteUpdatedAt: string; ownerUserId: string }
  | { outcome: 'stale'; message: string }
  | { outcome: 'reloaded' };

function staleResult(): PreferencesSyncResult {
  return { outcome: 'stale', message: bg.settings.preferencesChangedElsewhere };
}

function preferencesRow(userId: string, prefs: OnboardingPreferences) {
  return {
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
  };
}

/** The version token is the server string. Date round-trips drop microseconds. */
function serverUpdatedAt(data: unknown): string | null {
  if (Array.isArray(data)) {
    if (data.length === 0) return null;
    return serverUpdatedAt(data[0]);
  }
  if (!data || typeof data !== 'object') return null;
  const updatedAt = (data as { updated_at?: unknown }).updated_at;
  return typeof updatedAt === 'string' && updatedAt.length > 0 ? updatedAt : null;
}

function isUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  return (error as { code?: unknown }).code === '23505';
}

async function markProfileOnboarded(userId: string, displayName: string): Promise<void> {
  const sb = getSupabase();
  const { error } = await sb
    .from('profiles')
    .update({
      onboarding_completed_at: new Date().toISOString(),
      ...(displayName.trim() ? { display_name: displayName.trim() } : {}),
    })
    .eq('id', userId);
  if (error) throw error;
}

async function rejectStaleWrite(userId: string): Promise<PreferencesSyncResult> {
  try {
    const adopted = await adoptRemotePreferences(userId);
    if (!adopted) {
      throw new Error('Preferences were changed, but the latest version could not be loaded.');
    }
    return staleResult();
  } catch (error) {
    // Stop auto-sync from repeating a rejected write while the new row is unread.
    markPreferencesLoadFailed();
    throw error;
  }
}

/**
 * Writes only against the reconciled base. A missing base inserts; a present
 * base updates where `updated_at` still equals that exact string. Zero rows
 * or a unique violation means the row moved and this attempt stops.
 */
async function savePreferencesRow(userId: string): Promise<PreferencesSyncResult> {
  const local = useOnboardingStore.getState();
  const prefs = local.getPreferencesPayload();
  const savedJson = JSON.stringify(prefs);
  const base = local.remoteUpdatedAt;
  const sb = getSupabase();
  const row = preferencesRow(userId, prefs);

  if (typeof base === 'string' && base.length > 0) {
    const { data, error } = await sb
      .from('preferences')
      .update(row)
      .eq('user_id', userId)
      .eq('updated_at', base)
      .select('updated_at');
    if (error) throw error;
    const nextUpdatedAt = serverUpdatedAt(data);
    if (!nextUpdatedAt) return rejectStaleWrite(userId);
    try {
      await markProfileOnboarded(userId, prefs.displayName);
    } catch (error) {
      useOnboardingStore.setState({ remoteUpdatedAt: nextUpdatedAt, ownerUserId: userId });
      throw error;
    }
    return { outcome: 'saved', savedJson, remoteUpdatedAt: nextUpdatedAt, ownerUserId: userId };
  }

  const { data, error } = await sb.from('preferences').insert(row).select('updated_at').maybeSingle();
  if (error) {
    if (isUniqueViolation(error)) return rejectStaleWrite(userId);
    throw error;
  }
  const nextUpdatedAt = serverUpdatedAt(data);
  if (!nextUpdatedAt) throw new Error('Preferences were saved without a server version.');
  try {
    await markProfileOnboarded(userId, prefs.displayName);
  } catch (error) {
    useOnboardingStore.setState({ remoteUpdatedAt: nextUpdatedAt, ownerUserId: userId });
    throw error;
  }
  return { outcome: 'saved', savedJson, remoteUpdatedAt: nextUpdatedAt, ownerUserId: userId };
}

let preferencesWrite: { userId: string; pending: Promise<PreferencesSyncResult> } | null = null;

/**
 * Settings and the root bootstrap each mount this hook. A second caller joins
 * the in-flight save so it cannot lose compare-and-swap against itself.
 */
function singleFlightPreferencesWrite(
  userId: string,
  run: () => Promise<PreferencesSyncResult>,
): Promise<PreferencesSyncResult> {
  if (preferencesWrite?.userId === userId) return preferencesWrite.pending;
  const pending = run().finally(() => {
    if (preferencesWrite?.pending === pending) preferencesWrite = null;
  });
  preferencesWrite = { userId, pending };
  return pending;
}

async function syncPreferences(userId: string): Promise<PreferencesSyncResult> {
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
  // Manual save calls this directly. Reloading here is what stops an
  // unreconciled Settings save from writing empty drafts.
  if (!local.remoteReconciled || local.preferencesLoadFailed) {
    try {
      const loaded = await reconcilePreferences(userId);
      return loaded.stale ? staleResult() : { outcome: 'reloaded' };
    } catch (error) {
      markPreferencesLoadFailed();
      throw new Error(formatSupabaseNetworkError(error));
    }
  }
  try {
    return await savePreferencesRow(userId);
  } catch (error) {
    throw new Error(formatSupabaseNetworkError(error));
  }
}

export function usePreferencesSync() {
  const { userId } = useAuthSession();
  const completed = useOnboardingStore((s) => s.completed);
  const prefsSynced = useOnboardingStore((s) => s.prefsSynced);
  const isDirty = useOnboardingStore((s) => s.isDirty);
  const hasHydrated = useOnboardingStore((s) => s.hasHydrated);
  const hydrationFailed = useOnboardingStore((s) => s.hydrationFailed);
  const remoteReconciled = useOnboardingStore((s) => s.remoteReconciled);
  const preferencesLoadFailed = useOnboardingStore((s) => s.preferencesLoadFailed);
  const ownerUserId = useOnboardingStore((s) => s.ownerUserId);

  const syncMutation = useMutation({
    mutationFn: (): Promise<PreferencesSyncResult> => {
      if (!userId) return Promise.reject(new Error('Not signed in'));
      return singleFlightPreferencesWrite(userId, () => syncPreferences(userId));
    },
    onSuccess: (result) => {
      if (result.outcome !== 'saved') return;
      const latest = JSON.stringify(useOnboardingStore.getState().getPreferencesPayload());
      const synced = latest === result.savedJson;
      useOnboardingStore.setState({
        remoteUpdatedAt: result.remoteUpdatedAt,
        ownerUserId: result.ownerUserId,
        prefsSynced: synced,
        isDirty: !synced,
        preferencesStaleNotice: false,
      });
    },
    onError: (error) => {
      if (__DEV__) {
        console.warn('[preferences-sync]', formatSupabaseNetworkError(error));
      }
    },
  });

  const syncNow = useCallback(async () => {
    return syncMutation.mutateAsync();
  }, [syncMutation]);

  useEffect(() => {
    const ownsLocalChanges = !ownerUserId || ownerUserId === userId;
    if (
      userId &&
      hasHydrated &&
      !hydrationFailed &&
      remoteReconciled &&
      !preferencesLoadFailed &&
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
    preferencesLoadFailed,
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
