import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { canonicalGoals, isLegacyUntouchedSaveMoney } from '@/features/onboarding/goals';
import { canonicalDietTags } from '@/features/preferences/dietTags';
import {
  DEFAULT_MEAL_PREFERENCES,
  normalizeStoredPreferences,
  persistentMealPreferences,
  servingsCountFromHousehold,
  storedPreferencesDiffer,
  type MealPreferences,
} from '@/features/preferences/mealPreferences';
import { knownSpiceIds } from '@/shared/constants/spices';

export type OnboardingPreferences = {
  displayName: string;
  goals: string[];
  dietTags: string[];
  allergens: string[];
  householdSize: number;
  mealPreferences: MealPreferences;
  spiceRack: string[];
};

type OnboardingState = OnboardingPreferences & {
  completed: boolean;
  prefsSynced: boolean;
  /** Local edits that must be pushed before a remote row may replace them. */
  isDirty: boolean;
  /** ISO time of the last local preference edit. Not the compare-and-swap token. */
  updatedAt: string | null;
  /**
   * Exact `preferences.updated_at` last returned by the server.
   * Saves compare against this string. The update trigger overwrites any
   * timestamp the client sends, and parsing it through Date drops microseconds.
   */
  remoteUpdatedAt: string | null;
  /** Account that owns the persisted prefs. Null until this device binds them. */
  ownerUserId: string | null;
  /** True after persist rehydration finishes, including when storage fails. */
  hasHydrated: boolean;
  hydrationFailed: boolean;
  /** True only after a successful preferences load in this session. */
  remoteReconciled: boolean;
  /** Session-only. True when the preferences row could not be read. */
  preferencesLoadFailed: boolean;
  /**
   * Session-only. True after a stale server row replaced local edits, until
   * the next successful save. Settings uses it to explain the replacement.
   */
  preferencesStaleNotice: boolean;
  setDisplayName: (displayName: string) => void;
  setGoals: (goals: string[]) => void;
  setDietTags: (tags: string[]) => void;
  setAllergens: (allergens: string[]) => void;
  setHouseholdSize: (size: number) => void;
  setMealPreferences: (preferences: MealPreferences) => void;
  setSpiceRack: (spiceRack: string[]) => void;
  setCompleted: (v: boolean) => void;
  setPrefsSynced: (v: boolean) => void;
  setHasHydrated: (hasHydrated: boolean, hydrationFailed?: boolean) => void;
  reset: () => void;
  getPreferencesPayload: () => OnboardingPreferences;
};

const defaultPrefs: OnboardingPreferences = {
  displayName: '',
  goals: [],
  dietTags: [],
  allergens: [],
  householdSize: 2,
  mealPreferences: DEFAULT_MEAL_PREFERENCES,
  spiceRack: [],
};

function unsyncedPatch() {
  return {
    isDirty: true,
    prefsSynced: false,
    updatedAt: new Date().toISOString(),
  };
}

export const useOnboardingStore = create<OnboardingState>()(
  persist(
    (set, get) => ({
      ...defaultPrefs,
      completed: false,
      prefsSynced: false,
      isDirty: false,
      updatedAt: null,
      remoteUpdatedAt: null,
      ownerUserId: null,
      hasHydrated: false,
      hydrationFailed: false,
      remoteReconciled: false,
      preferencesLoadFailed: false,
      preferencesStaleNotice: false,
      setDisplayName: (displayName) => set({ displayName, ...unsyncedPatch() }),
      setGoals: (goals) => set({ goals: canonicalGoals(goals), ...unsyncedPatch() }),
      setDietTags: (dietTags) => set({ dietTags: canonicalDietTags(dietTags), ...unsyncedPatch() }),
      setAllergens: (allergens) => set({ allergens, ...unsyncedPatch() }),
      setHouseholdSize: (householdSize) => set({ householdSize, ...unsyncedPatch() }),
      setMealPreferences: (mealPreferences) => {
        const next = persistentMealPreferences(mealPreferences);
        set({
          mealPreferences: next,
          householdSize: servingsCountFromHousehold(next.servings?.[0]),
          ...unsyncedPatch(),
        });
      },
      setSpiceRack: (spiceRack) => set({ spiceRack: knownSpiceIds(spiceRack), ...unsyncedPatch() }),
      setCompleted: (v) => set({ completed: v }),
      setPrefsSynced: (v) => set(v ? { prefsSynced: true, isDirty: false } : unsyncedPatch()),
      setHasHydrated: (hasHydrated, hydrationFailed = false) => set({ hasHydrated, hydrationFailed }),
      reset: () =>
        set({
          ...defaultPrefs,
          completed: false,
          prefsSynced: false,
          isDirty: false,
          updatedAt: null,
          remoteUpdatedAt: null,
          ownerUserId: null,
          remoteReconciled: false,
          preferencesLoadFailed: false,
          preferencesStaleNotice: false,
        }),
      getPreferencesPayload: () => {
        const { displayName, goals, dietTags, allergens, householdSize, mealPreferences, spiceRack } = get();
        const normalized = normalizeStoredPreferences(dietTags, mealPreferences, householdSize);
        return {
          displayName,
          goals: canonicalGoals(goals),
          dietTags: normalized.dietTags,
          allergens,
          householdSize: normalized.householdSize,
          mealPreferences: normalized.mealPreferences,
          spiceRack,
        };
      },
    }),
    {
      name: 'onboarding-state',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        displayName: state.displayName,
        goals: state.goals,
        dietTags: state.dietTags,
        allergens: state.allergens,
        householdSize: state.householdSize,
        mealPreferences: state.mealPreferences,
        spiceRack: state.spiceRack,
        completed: state.completed,
        prefsSynced: state.prefsSynced,
        isDirty: state.isDirty,
        updatedAt: state.updatedAt,
        remoteUpdatedAt: state.remoteUpdatedAt,
        ownerUserId: state.ownerUserId,
      }),
      onRehydrateStorage: () => (state, error) => {
        if (error) {
          console.warn('[onboarding-hydrate]', error);
          useOnboardingStore.setState({ hasHydrated: true, hydrationFailed: true });
          return;
        }
        if (!state) {
          useOnboardingStore.setState({ hasHydrated: true, hydrationFailed: false });
          return;
        }
        const normalized = normalizeStoredPreferences(state.dietTags, state.mealPreferences, state.householdSize);
        const changed = storedPreferencesDiffer(state.dietTags, state.mealPreferences, state.householdSize);
        const storedGoals = Array.isArray(state.goals) ? state.goals : [];
        const goals = isLegacyUntouchedSaveMoney({
          goals: storedGoals,
          updatedAt: state.updatedAt,
          isDirty: state.isDirty,
        })
          ? []
          : canonicalGoals(storedGoals);
        const goalsChanged =
          goals.length !== storedGoals.length || goals.some((id, index) => id !== storedGoals[index]);
        useOnboardingStore.setState({
          hasHydrated: true,
          hydrationFailed: false,
          ...(goalsChanged ? { goals } : {}),
          ...(changed
            ? {
                dietTags: normalized.dietTags,
                mealPreferences: normalized.mealPreferences,
                householdSize: normalized.householdSize,
                isDirty: true,
                prefsSynced: false,
              }
            : {}),
        });
      },
    },
  ),
);

/** Runs after persist rehydration, including when storage throws. */
export function afterOnboardingHydration(run: () => void): void {
  if (useOnboardingStore.getState().hasHydrated) {
    run();
    return;
  }
  const unsubscribe = useOnboardingStore.subscribe((state, previous) => {
    if (!previous.hasHydrated && state.hasHydrated) {
      unsubscribe();
      run();
    }
  });
}
