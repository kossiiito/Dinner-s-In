import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

type OnboardingState = {
  completed: boolean;
  setCompleted: (v: boolean) => void;
};

export const useOnboardingStore = create<OnboardingState>()(
  persist(
    (set) => ({
      completed: false,
      setCompleted: (v) => set({ completed: v }),
    }),
    {
      name: 'onboarding-state',
      storage: createJSONStorage(() => AsyncStorage),
    },
  ),
);
