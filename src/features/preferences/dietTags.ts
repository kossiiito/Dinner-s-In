export const DIET_IDENTITY_IDS = ['vegetarian', 'vegan', 'pescatarian', 'keto'] as const;
export const DIET_ADDON_IDS = ['high_protein', 'gluten_free'] as const;

export type DietIdentityId = (typeof DIET_IDENTITY_IDS)[number];
export type DietAddonId = (typeof DIET_ADDON_IDS)[number];
export type DietTagId = DietIdentityId | DietAddonId;

export const DIET_OPTIONS = [
  { id: 'vegetarian', label: 'Vegetarian', icon: '🥬', kind: 'identity' },
  { id: 'vegan', label: 'Vegan', icon: '🌱', kind: 'identity' },
  { id: 'pescatarian', label: 'Pescatarian', icon: '🐟', kind: 'identity' },
  { id: 'keto', label: 'Keto', icon: '🥑', kind: 'identity' },
  { id: 'high_protein', label: 'High protein', icon: '💪', kind: 'addon' },
  { id: 'gluten_free', label: 'Gluten-free', icon: '', kind: 'addon' },
] as const;

const IDENTITY_IDS = new Set<string>(DIET_IDENTITY_IDS);
const ADDON_IDS = new Set<string>(DIET_ADDON_IDS);

export function dietIdentity(tags: readonly string[]): DietIdentityId | null {
  const match = tags.find((tag) => IDENTITY_IDS.has(tag));
  return match ? (match as DietIdentityId) : null;
}

/** One identity tag, plus any add-on tags. `none` clears the identity and keeps add-ons. */
export function toggleDietTag(tags: readonly string[], id: DietTagId | 'none'): string[] {
  const addons = DIET_ADDON_IDS.filter((addon) => tags.includes(addon));
  if (id === 'none') return [...addons];
  if (ADDON_IDS.has(id)) {
    return tags.includes(id) ? tags.filter((tag) => tag !== id) : [...tags, id];
  }
  if (tags.includes(id)) return [...addons];
  return [id, ...addons];
}

export function canonicalDietTags(tags: readonly string[]): string[] {
  const raw = tags.map((tag) => tag.trim().toLowerCase()).filter(Boolean);
  const identity = raw.find((tag) => IDENTITY_IDS.has(tag));
  const addons = DIET_ADDON_IDS.filter((addon) => raw.includes(addon));
  return [...(identity ? [identity] : []), ...addons];
}
