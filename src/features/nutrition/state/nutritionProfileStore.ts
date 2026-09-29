import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import type { MacroTargets, NutritionProfileInput } from '@/features/nutrition/types';

type NutritionProfileState = {
  profile: NutritionProfileInput | null;
  targets: MacroTargets | null;
  /** True once we've either pulled a remote profile or confirmed there isn't one, for this login session. */
  hydratedFromRemote: boolean;
  setProfile: (profile: NutritionProfileInput, targets: MacroTargets) => void;
  setHydratedFromRemote: (v: boolean) => void;
  reset: () => void;
};

export const useNutritionProfileStore = create<NutritionProfileState>()(
  persist(
    (set) => ({
      profile: null,
      targets: null,
      hydratedFromRemote: false,
      setProfile: (profile, targets) => set({ profile, targets }),
      setHydratedFromRemote: (v) => set({ hydratedFromRemote: v }),
      reset: () => set({ profile: null, targets: null, hydratedFromRemote: false }),
    }),
    {
      name: 'nutrition-profile-state',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({ profile: state.profile, targets: state.targets }),
    },
  ),
);
