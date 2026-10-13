import { useFamilySelectionStore } from '@/features/family/state/familySelectionStore';
import { useProfileAvatarStore } from '@/features/family/state/profileAvatarStore';
import { useNutritionProfileStore } from '@/features/nutrition/state/nutritionProfileStore';
import { usePantryStore } from '@/features/pantry/state/pantryStore';
import { useOnboardingStore } from '@/shared/storage/onboardingStore';

/**
 * These stores contain account data or account-derived selections. Their
 * persisted keys are intentionally stable for migration compatibility, so
 * clear them at the auth boundary rather than allowing one device account to
 * see another account's previous local state.
 */
export function clearAuthScopedState(options?: { keepPreferences?: boolean }): void {
  usePantryStore.getState().reset();
  useFamilySelectionStore.getState().reset();
  useProfileAvatarStore.getState().reset();
  useNutritionProfileStore.getState().reset();
  if (!options?.keepPreferences) useOnboardingStore.getState().reset();
}
