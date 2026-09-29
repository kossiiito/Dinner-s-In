import type { ImageSourcePropType } from 'react-native';

export const PROFILE_AVATARS = [
  { id: 'sun', image: require('../../../assets/avatar-01.png'), label: 'Chef' },
  { id: 'leaf', image: require('../../../assets/avatar-02.png'), label: 'Gardener' },
  { id: 'star', image: require('../../../assets/avatar-03.png'), label: 'Explorer' },
  { id: 'heart', image: require('../../../assets/avatar-04.png'), label: 'Artist' },
  { id: 'bolt', image: require('../../../assets/avatar-05.png'), label: 'Bright' },
  { id: 'moon', image: require('../../../assets/avatar-06.png'), label: 'Dreamer' },
  { id: 'avatar-07', image: require('../../../assets/avatar-07.png'), label: 'Friend' },
  { id: 'avatar-08', image: require('../../../assets/avatar-08.png'), label: 'Companion' },
] as const satisfies ReadonlyArray<{
  id: string;
  image: ImageSourcePropType;
  label: string;
}>;

export type ProfileAvatarId = (typeof PROFILE_AVATARS)[number]['id'];

export function getProfileAvatar(avatarId: string | undefined, profileId?: string) {
  const selected = PROFILE_AVATARS.find((avatar) => avatar.id === avatarId);
  if (selected) return selected;
  if (!profileId) return PROFILE_AVATARS[0];

  const hash = Array.from(profileId).reduce((total, character) => total + character.charCodeAt(0), 0);
  return PROFILE_AVATARS[hash % PROFILE_AVATARS.length];
}
