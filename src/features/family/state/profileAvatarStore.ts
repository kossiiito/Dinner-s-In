import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import type { ProfileAvatarId } from '@/features/family/avatarOptions';

type ProfileAvatarState = {
  avatars: Record<string, ProfileAvatarId>;
  ownerUserId: string | null;
  setAvatar: (profileId: string, avatarId: ProfileAvatarId) => void;
  reset: (ownerUserId?: string | null) => void;
};

export const useProfileAvatarStore = create<ProfileAvatarState>()(
  persist(
    (set) => ({
      avatars: {},
      ownerUserId: null,
      setAvatar: (profileId, avatarId) =>
        set((state) => ({ avatars: { ...state.avatars, [profileId]: avatarId } })),
      reset: (ownerUserId = null) => set({ avatars: {}, ownerUserId }),
    }),
    {
      name: 'profile-avatar-selections',
      storage: createJSONStorage(() => AsyncStorage),
    },
  ),
);
