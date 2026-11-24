import type { ProfileAvatarId } from './avatarOptions';

export type MemberProfileKind = 'child' | 'baby' | 'adult_guest' | 'self';

export type MemberProfile = {
  id: string;
  ownerUserId: string;
  displayName: string;
  kind: MemberProfileKind;
  allergies: string[];
  dislikes: string[];
  likes: string[];
  notes?: string | null;
  ageYears?: number | null;
  createdAt: string;
  updatedAt: string;
  /** Stored locally so older member_profiles rows remain schema-compatible. */
  avatarId?: ProfileAvatarId;
};

export type MemberProfileInput = {
  displayName: string;
  kind: MemberProfileKind;
  allergies: string[];
  dislikes: string[];
  likes: string[];
  notes?: string | null;
  ageYears?: number | null;
  avatarId?: ProfileAvatarId;
};

export type DinnerShareStatus = 'active' | 'ended';

/** Partners see a name only; health lists arrive merged, never per person. */
export type DinnerShareMemberSummary = {
  userId: string;
  displayName: string | null;
};

export type DinnerShareProfileSummary = {
  id: string;
  displayName: string;
  kind: MemberProfileKind;
  ownerUserId: string;
};

export type DinnerShareMergedSummary = {
  allergens: string[];
  dietTags: string[];
  dislikes: string[];
  likes: string[];
};

export type DinnerShareSummary = {
  share: {
    id: string;
    status: DinnerShareStatus;
    inviteCode: string;
    hostUserId: string;
    expiresAt: string | null;
    createdAt: string;
  };
  members: DinnerShareMemberSummary[];
  profiles: DinnerShareProfileSummary[];
  merged: DinnerShareMergedSummary;
};
