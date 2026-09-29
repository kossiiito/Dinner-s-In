import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/**
 * Which family filters should be folded into the next AI suggestion.
 * Local-only (device) selection — the underlying profiles/share data lives
 * in Supabase; this store just remembers the user's toggle state.
 */
type FamilySelectionState = {
  activeProfileIds: string[];
  activeShareId: string | null;
  toggleProfile: (id: string) => void;
  setActiveShareId: (id: string | null) => void;
  clearProfile: (id: string) => void;
  reset: () => void;
};

export const useFamilySelectionStore = create<FamilySelectionState>()(
  persist(
    (set, get) => ({
      activeProfileIds: [],
      activeShareId: null,
      toggleProfile: (id) => {
        const current = get().activeProfileIds;
        set({
          activeProfileIds: current.includes(id)
            ? current.filter((p) => p !== id)
            : [...current, id],
        });
      },
      clearProfile: (id) =>
        set({ activeProfileIds: get().activeProfileIds.filter((p) => p !== id) }),
      setActiveShareId: (id) => set({ activeShareId: id }),
      reset: () => set({ activeProfileIds: [], activeShareId: null }),
    }),
    {
      name: 'family-selection-state',
      storage: createJSONStorage(() => AsyncStorage),
    },
  ),
);
