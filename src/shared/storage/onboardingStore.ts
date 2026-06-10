import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export type OnboardingPreferences = {
  goals: string[];
  dietTags: string[];
  allergens: string[];
  householdSize: number;
};

type OnboardingState = OnboardingPreferences & {
  completed: boolean;
  prefsSynced: boolean;
  setGoals: (goals: string[]) => void;
  setDietTags: (tags: string[]) => void;
  setAllergens: (allergens: string[]) => void;
  setHouseholdSize: (size: number) => void;
  setCompleted: (v: boolean) => void;
  setPrefsSynced: (v: boolean) => void;
  getPreferencesPayload: () => OnboardingPreferences;
};

const defaultPrefs: OnboardingPreferences = {
  goals: ['save_money'],
  dietTags: [],
  allergens: [],
  householdSize: 2,
};

export const useOnboardingStore = create<OnboardingState>()(
  persist(
    (set, get) => ({
      ...defaultPrefs,
      completed: false,
      prefsSynced: false,
      setGoals: (goals) => set({ goals }),
      setDietTags: (dietTags) => set({ dietTags }),
      setAllergens: (allergens) => set({ allergens }),
      setHouseholdSize: (householdSize) => set({ householdSize }),
      setCompleted: (v) => set({ completed: v }),
      setPrefsSynced: (v) => set({ prefsSynced: v }),
      getPreferencesPayload: () => {
        const { goals, dietTags, allergens, householdSize } = get();
        return { goals, dietTags, allergens, householdSize };
      },
    }),
    {
      name: 'onboarding-state',
      storage: createJSONStorage(() => AsyncStorage),
    },
  ),
);
