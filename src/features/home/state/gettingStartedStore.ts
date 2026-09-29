import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export type GettingStartedProgress = {
  active: boolean;
  receiptScanned: boolean;
  pantryReady: boolean;
  recipeGenerated: boolean;
};

type GettingStartedState = {
  currentUserId: string | null;
  progressByUser: Record<string, GettingStartedProgress>;
  activateForUser: (userId: string) => void;
  setCurrentUser: (userId: string | null, activateIfMissing: boolean) => void;
  markReceiptScanned: () => void;
  markPantryReady: () => void;
  markRecipeGenerated: () => void;
};

const initialProgress = (): GettingStartedProgress => ({
  active: true,
  receiptScanned: false,
  pantryReady: false,
  recipeGenerated: false,
});

function markCurrentMilestone(
  state: GettingStartedState,
  milestone: 'receiptScanned' | 'pantryReady' | 'recipeGenerated',
): Partial<GettingStartedState> {
  const userId = state.currentUserId;
  if (!userId) return {};
  const current = state.progressByUser[userId];
  if (!current?.active || current[milestone]) return {};

  return {
    progressByUser: {
      ...state.progressByUser,
      [userId]: { ...current, [milestone]: true },
    },
  };
}

export function getGettingStartedPercent(progress: GettingStartedProgress): number {
  return (
    20 +
    (progress.receiptScanned ? 30 : 0) +
    (progress.pantryReady ? 25 : 0) +
    (progress.recipeGenerated ? 25 : 0)
  );
}

export const useGettingStartedStore = create<GettingStartedState>()(
  persist(
    (set) => ({
      currentUserId: null,
      progressByUser: {},
      activateForUser: (userId) =>
        set((state) => ({
          currentUserId: userId,
          progressByUser: {
            ...state.progressByUser,
            [userId]: state.progressByUser[userId] ?? initialProgress(),
          },
        })),
      setCurrentUser: (userId, activateIfMissing) =>
        set((state) => {
          if (!userId) return { currentUserId: null };
          const existing = state.progressByUser[userId];
          return {
            currentUserId: userId,
            progressByUser:
              existing || !activateIfMissing
                ? state.progressByUser
                : { ...state.progressByUser, [userId]: initialProgress() },
          };
        }),
      markReceiptScanned: () =>
        set((state) => markCurrentMilestone(state, 'receiptScanned')),
      markPantryReady: () =>
        set((state) => markCurrentMilestone(state, 'pantryReady')),
      markRecipeGenerated: () =>
        set((state) => markCurrentMilestone(state, 'recipeGenerated')),
    }),
    {
      name: 'getting-started-state',
      storage: createJSONStorage(() => AsyncStorage),
    },
  ),
);
