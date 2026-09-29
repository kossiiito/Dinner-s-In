import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import type { ProfileAvatarId } from '@/features/family/avatarOptions';

type ProfileAvatarState = {
  avatars: Record<string, ProfileAvatarId>;
  setAvatar: (profileId: string, avatarId: ProfileAvatarId) => void;
  reset: () => void;
};

export const useProfileAvatarStore = create<ProfileAvatarState>()(
  persist(
    (set) => ({
      avatars: {},
      setAvatar: (profileId, avatarId) =>
        set((state) => ({ avatars: { ...state.avatars, [profileId]: avatarId } })),
      reset: () => set({ avatars: {} }),
    }),
    {
      name: 'profile-avatar-selections',
      storage: createJSONStorage(() => AsyncStorage),
    },
  ),
);
