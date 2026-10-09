import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import {
  DEFAULT_MEAL_PREFERENCES,
  type MealPreferences,
} from '@/features/preferences/mealPreferences';

export type OnboardingPreferences = {
  displayName: string;
  goals: string[];
  dietTags: string[];
  allergens: string[];
  householdSize: number;
  mealPreferences: MealPreferences;
};

type OnboardingState = OnboardingPreferences & {
  completed: boolean;
  prefsSynced: boolean;
  setDisplayName: (displayName: string) => void;
  setGoals: (goals: string[]) => void;
  setDietTags: (tags: string[]) => void;
  setAllergens: (allergens: string[]) => void;
  setHouseholdSize: (size: number) => void;
  setMealPreferences: (preferences: MealPreferences) => void;
  setCompleted: (v: boolean) => void;
  setPrefsSynced: (v: boolean) => void;
  reset: () => void;
  getPreferencesPayload: () => OnboardingPreferences;
};

const defaultPrefs: OnboardingPreferences = {
  displayName: '',
  goals: ['save_money'],
  dietTags: [],
  allergens: [],
  householdSize: 2,
  mealPreferences: DEFAULT_MEAL_PREFERENCES,
};

export const useOnboardingStore = create<OnboardingState>()(
  persist(
    (set, get) => ({
      ...defaultPrefs,
      completed: false,
      prefsSynced: false,
      setDisplayName: (displayName) => set({ displayName }),
      setGoals: (goals) => set({ goals }),
      setDietTags: (dietTags) => set({ dietTags }),
      setAllergens: (allergens) => set({ allergens }),
      setHouseholdSize: (householdSize) => set({ householdSize }),
      setMealPreferences: (mealPreferences) => set({ mealPreferences, prefsSynced: false }),
      setCompleted: (v) => set({ completed: v }),
      setPrefsSynced: (v) => set({ prefsSynced: v }),
      reset: () => set({ ...defaultPrefs, completed: false, prefsSynced: false }),
      getPreferencesPayload: () => {
        const { displayName, goals, dietTags, allergens, householdSize, mealPreferences } = get();
        return { displayName, goals, dietTags, allergens, householdSize, mealPreferences };
      },
    }),
    {
      name: 'onboarding-state',
      storage: createJSONStorage(() => AsyncStorage),
    },
  ),
);
