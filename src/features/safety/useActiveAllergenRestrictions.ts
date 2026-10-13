import { useAuthSession } from '@/features/auth/hooks/useAuthSession';
import { useFamilySelectionStore } from '@/features/family/state/familySelectionStore';
import { useDinnerShare } from '@/features/family/state/useDinnerShare';
import { useHouseholdProfiles } from '@/features/family/state/useHouseholdProfiles';
import { mergeAllergenRestrictions } from '@/features/safety/allergenValidator';
import { useOnboardingStore } from '@/shared/storage/onboardingStore';

/**
 * Allergens that must be respected right now: the signed-in user, selected
 * child profiles, and the active dinner share when this user is the host.
 * Ready is false until those sources have loaded, or when a selected source failed.
 */
export function useActiveAllergenRestrictions() {
  const { userId } = useAuthSession();
  const allergens = useOnboardingStore((state) => state.allergens);
  const preferencesLoadFailed = useOnboardingStore((state) => state.preferencesLoadFailed);
  const activeProfileIds = useFamilySelectionStore((state) => state.activeProfileIds);
  const selectedShareId = useFamilySelectionStore((state) => state.activeShareId);
  const { profiles, isLoading: profilesLoading, error: profilesError } = useHouseholdProfiles();
  const {
    activeShareId: liveShareId,
    isLoadingActive,
    activeShareError,
    summary,
    isLoadingSummary,
    summaryError,
  } = useDinnerShare();

  const profilesPending = activeProfileIds.length > 0 && (profilesLoading || profilesError != null);
  const shareSelected = Boolean(selectedShareId);
  const shareFailed = shareSelected && (activeShareError != null || summaryError != null);
  const shareLoading =
    shareSelected &&
    (isLoadingActive ||
      (Boolean(liveShareId) && (isLoadingSummary || summary == null) && summaryError == null));
  const isHost = Boolean(summary && userId && summary.share.hostUserId === userId && selectedShareId);
  const activeProfiles = profiles.filter((profile) => activeProfileIds.includes(profile.id));
  const restrictions = mergeAllergenRestrictions(
    allergens,
    activeProfiles.flatMap((profile) => profile.allergies),
    isHost ? summary?.merged.allergens : undefined,
  );

  return {
    restrictions,
    ready: !preferencesLoadFailed && !profilesPending && !shareFailed && !shareLoading,
  };
}
