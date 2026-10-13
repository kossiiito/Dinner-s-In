import type { ProfileAvatarId } from '@/features/family/avatarOptions';
import type { MemberProfile, MemberProfileKind } from '@/features/family/types';
import { ONBOARDING_ALLERGENS } from '@/features/onboarding/onboardingOptions';

export const PROFILE_ALLERGY_PRESETS = ONBOARDING_ALLERGENS;

export const PROFILE_DISLIKE_PRESETS = [
  'Mushrooms',
  'Spicy food',
  'Onions',
  'Tomatoes',
  'Seafood',
  'Cilantro',
  'Olives',
  'Bell peppers',
] as const;

export const PROFILE_LIKE_PRESETS = [
  'Pasta',
  'Chicken',
  'Rice',
  'Fruit',
  'Cheese',
  'Eggs',
  'Potatoes',
] as const;

const CUSTOM_TAG_MAX = 40;

export type ProfileFormKind = Exclude<MemberProfileKind, 'self'>;

export type HouseholdProfileFormState = {
  displayName: string;
  kind: ProfileFormKind;
  ageYears: string;
  allergies: string[];
  dislikes: string[];
  likes: string[];
  notes: string;
  avatarId?: ProfileAvatarId;
};

export const emptyHouseholdProfileForm: HouseholdProfileFormState = {
  displayName: '',
  kind: 'child',
  ageYears: '',
  allergies: [],
  dislikes: [],
  likes: [],
  notes: '',
  avatarId: 'sun',
};

function collapsed(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

function sameTag(left: string, right: string): boolean {
  return left.trim().toLowerCase() === right.trim().toLowerCase();
}

function canonicalTag(value: string, presets: readonly string[]): string {
  return presets.find((preset) => sameTag(preset, value)) ?? value;
}

export function profileFormKind(kind: MemberProfileKind): ProfileFormKind {
  if (kind === 'baby') return 'baby';
  if (kind === 'adult_guest') return 'adult_guest';
  return 'child';
}

/** Split leftover commas from older free-text saves and keep preset spelling. */
export function hydrateTags(values: readonly string[], presets: readonly string[]): string[] {
  const next: string[] = [];
  for (const entry of values) {
    for (const part of entry.split(',')) {
      const label = canonicalTag(collapsed(part), presets);
      if (!label || next.some((item) => sameTag(item, label))) continue;
      next.push(label);
    }
  }
  return next;
}

export function householdFormFromProfile(
  profile: Pick<MemberProfile, 'displayName' | 'kind' | 'ageYears' | 'allergies' | 'dislikes' | 'likes' | 'notes'>,
  avatarId?: ProfileAvatarId,
): HouseholdProfileFormState {
  return {
    displayName: profile.displayName,
    kind: profileFormKind(profile.kind),
    ageYears: profile.ageYears == null ? '' : String(profile.ageYears),
    allergies: hydrateTags(profile.allergies, PROFILE_ALLERGY_PRESETS),
    dislikes: hydrateTags(profile.dislikes, PROFILE_DISLIKE_PRESETS),
    likes: hydrateTags(profile.likes, PROFILE_LIKE_PRESETS),
    notes: profile.notes ?? '',
    avatarId,
  };
}

export function toggleTag(values: readonly string[], tag: string): string[] {
  if (values.some((item) => sameTag(item, tag))) {
    return values.filter((item) => !sameTag(item, tag));
  }
  return [...values, tag];
}

export function removeTag(values: readonly string[], tag: string): string[] {
  return values.filter((item) => !sameTag(item, tag));
}

export function customTags(values: readonly string[], presets: readonly string[]): string[] {
  return values.filter((item) => !presets.some((preset) => sameTag(item, preset)));
}

export function isTagSelected(values: readonly string[], tag: string): boolean {
  return values.some((item) => sameTag(item, tag));
}

export function addCustomTag(
  values: readonly string[],
  raw: string,
  presets: readonly string[],
): { ok: true; values: string[]; added: boolean } | { ok: false; reason: 'empty' | 'too_long' } {
  const value = collapsed(raw);
  if (!value) return { ok: false, reason: 'empty' };
  if (value.length > CUSTOM_TAG_MAX) return { ok: false, reason: 'too_long' };
  const label = canonicalTag(value, presets);
  if (values.some((item) => sameTag(item, label))) {
    return { ok: true, values: [...values], added: false };
  }
  return { ok: true, values: [...values, label], added: true };
}

function profileAgeMax(kind: MemberProfileKind): number {
  return kind === 'adult_guest' ? 120 : 18;
}

function isTypableAge(text: string, max: number): boolean {
  if (text === '') return true;
  if (/^\d+\.$/.test(text)) {
    const whole = Number(text.slice(0, -1));
    return Number.isFinite(whole) && whole <= max;
  }
  if (!/^\d+(\.\d)?$/.test(text)) return false;
  const value = Number(text);
  return Number.isFinite(value) && value <= max;
}

/** Keep digits and one decimal while typing. Drop letters and values past the kind limit. */
export function sanitizeProfileAgeInput(raw: string, kind: MemberProfileKind): string {
  const max = profileAgeMax(kind);
  const cleaned = raw.replace(/,/g, '.').replace(/[^\d.]/g, '');
  const dot = cleaned.indexOf('.');
  const body =
    dot === -1 ? cleaned : `${cleaned.slice(0, dot)}.${cleaned.slice(dot + 1).replace(/\./g, '').slice(0, 1)}`;
  const text = body.startsWith('.') ? body.slice(1) : body;
  if (isTypableAge(text, max)) return text;
  for (let length = text.length - 1; length > 0; length -= 1) {
    const prefix = text.slice(0, length);
    if (isTypableAge(prefix, max)) return prefix;
  }
  return '';
}

export function parseProfileAge(
  raw: string,
  kind: MemberProfileKind,
): { ok: true; value: number | null } | { ok: false } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: null };
  const normalized = trimmed.replace(',', '.');
  if (!/^\d+(\.\d)?$/.test(normalized)) return { ok: false };
  const value = Number(normalized);
  if (!Number.isFinite(value) || value < 0) return { ok: false };
  if (value > profileAgeMax(kind)) return { ok: false };
  return { ok: true, value };
}
