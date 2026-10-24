import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import type { MacroTargets, NutritionProfileInput } from '@/features/nutrition/types';

type NutritionProfileState = {
  profile: NutritionProfileInput | null;
  targets: MacroTargets | null;
  ownerUserId: string | null;
  /** True once we've either pulled a remote profile or confirmed there isn't one, for this login session. */
  hydratedFromRemote: boolean;
  setProfile: (profile: NutritionProfileInput, targets: MacroTargets) => void;
  setHydratedFromRemote: (v: boolean) => void;
  reset: (ownerUserId?: string | null) => void;
};

export const useNutritionProfileStore = create<NutritionProfileState>()(
  persist(
    (set) => ({
      profile: null,
      targets: null,
      ownerUserId: null,
      hydratedFromRemote: false,
      setProfile: (profile, targets) => set({ profile, targets }),
      setHydratedFromRemote: (v) => set({ hydratedFromRemote: v }),
      reset: (ownerUserId = null) =>
        set({ profile: null, targets: null, hydratedFromRemote: false, ownerUserId }),
    }),
    {
      name: 'nutrition-profile-state',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        profile: state.profile,
        targets: state.targets,
        ownerUserId: state.ownerUserId,
      }),
    },
  ),
);
