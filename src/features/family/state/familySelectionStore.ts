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
  ownerUserId: string | null;
  toggleProfile: (id: string) => void;
  setActiveShareId: (id: string | null) => void;
  clearProfile: (id: string) => void;
  reset: (ownerUserId?: string | null) => void;
};

export const useFamilySelectionStore = create<FamilySelectionState>()(
  persist(
    (set, get) => ({
      activeProfileIds: [],
      activeShareId: null,
      ownerUserId: null,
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
      reset: (ownerUserId = null) => set({ activeProfileIds: [], activeShareId: null, ownerUserId }),
    }),
    {
      name: 'family-selection-state',
      storage: createJSONStorage(() => AsyncStorage),
    },
  ),
);
