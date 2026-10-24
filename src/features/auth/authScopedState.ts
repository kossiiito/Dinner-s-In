import { useFamilySelectionStore } from '@/features/family/state/familySelectionStore';
import { useProfileAvatarStore } from '@/features/family/state/profileAvatarStore';
import { useNutritionProfileStore } from '@/features/nutrition/state/nutritionProfileStore';
import { usePantryStore } from '@/features/pantry/state/pantryStore';
import { useOnboardingStore } from '@/shared/storage/onboardingStore';

/**
 * These stores contain account data or account-derived selections. Their
 * persisted keys are intentionally stable for migration compatibility, so
 * each one records `ownerUserId` and is cleared only when the resolved
 * account is different — after that store's own persist hydration.
 */
type OwnedAccountStore = {
  persist: {
    hasHydrated: () => boolean;
    onFinishHydration: (listener: () => void) => () => void;
  };
  getState: () => {
    ownerUserId: string | null;
    reset: (ownerUserId?: string | null) => void;
  };
  setState: (partial: { ownerUserId: string | null }) => void;
};

const accountStores: OwnedAccountStore[] = [
  usePantryStore,
  useFamilySelectionStore,
  useProfileAvatarStore,
  useNutritionProfileStore,
];

let observedUserId: string | null | undefined;
let accountReconcileGeneration = 0;

export function resetAuthScopedObservationForTests(): void {
  observedUserId = undefined;
  accountReconcileGeneration += 1;
}

export function consumeAuthUserTransition(userId: string | null):
  | { changed: false }
  | { changed: true; previous: string | null | undefined } {
  if (observedUserId === userId) return { changed: false };
  const previous = observedUserId;
  observedUserId = userId;
  return { changed: true, previous };
}

/**
 * Cold start with the same owner keeps the store. Legacy rows with no owner
 * are adopted only on the first resolve of a restored session. A later sign-in
 * after sign-out, a different account, and sign-out itself clear the store.
 */
export function accountStoreAction(
  ownerUserId: string | null,
  resolvedUserId: string | null,
  previous: string | null | undefined,
): 'keep' | 'adopt' | 'reset' {
  if (resolvedUserId !== null && ownerUserId === resolvedUserId) return 'keep';
  if (resolvedUserId !== null && ownerUserId === null && previous === undefined) return 'adopt';
  return 'reset';
}

function afterPersistHydration(store: OwnedAccountStore, run: () => void): void {
  if (store.persist.hasHydrated()) {
    run();
    return;
  }
  const unsubscribe = store.persist.onFinishHydration(() => {
    unsubscribe();
    run();
  });
}

function applyAccountStoreAction(
  store: OwnedAccountStore,
  resolvedUserId: string | null,
  previous: string | null | undefined,
): void {
  const ownerUserId = store.getState().ownerUserId ?? null;
  const action = accountStoreAction(ownerUserId, resolvedUserId, previous);
  if (action === 'keep') return;
  if (action === 'adopt') {
    store.setState({ ownerUserId: resolvedUserId });
    return;
  }
  store.getState().reset(resolvedUserId);
}

export function reconcilePersistedAccountStores(
  resolvedUserId: string | null,
  previous: string | null | undefined,
): void {
  const generation = ++accountReconcileGeneration;
  for (const store of accountStores) {
    afterPersistHydration(store, () => {
      if (generation !== accountReconcileGeneration) return;
      applyAccountStoreAction(store, resolvedUserId, previous);
    });
  }
}

export function clearAuthScopedState(options?: { keepPreferences?: boolean }): void {
  if (!options?.keepPreferences) useOnboardingStore.getState().reset();
}
