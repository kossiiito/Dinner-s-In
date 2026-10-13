import { canonicalDietTags } from '@/features/preferences/dietTags';

export const MEAL_PREFERENCE_GROUPS = [
  {
    id: 'cuisine',
    label: 'Cuisine',
    mode: 'multiple',
    options: ['American', 'Italian', 'Mexican', 'Asian', 'Mediterranean', 'Indian', 'Middle Eastern', 'Bulgarian'],
    popularOptions: ['American', 'Italian', 'Mexican', 'Asian'],
  },
  {
    id: 'meal_type',
    label: 'Meal type',
    mode: 'single',
    options: ['Dinner', 'Lunch', 'Breakfast', 'Snack'],
    popularOptions: ['Dinner', 'Lunch'],
  },
  {
    id: 'cooking_time',
    label: 'Cooking time',
    mode: 'single',
    options: ['Up to 15 min', 'Up to 30 min', 'Up to 45 min', '45+ min'],
    popularOptions: [],
  },
  {
    id: 'difficulty',
    label: 'Difficulty',
    mode: 'single',
    options: ['Easy', 'Medium', 'Advanced'],
    popularOptions: ['Easy', 'Medium'],
  },
  {
    id: 'spice_level',
    label: 'Spice level',
    mode: 'single',
    options: ['Mild', 'Medium', 'Spicy'],
    popularOptions: ['Mild', 'Medium'],
  },
  {
    id: 'budget',
    label: 'Budget',
    mode: 'single',
    options: ['Budget-friendly', 'Standard', 'No limit'],
    popularOptions: ['Budget-friendly', 'Standard'],
  },
  {
    id: 'equipment',
    label: 'Equipment available',
    mode: 'multiple',
    options: ['Stovetop', 'Oven', 'Air fryer', 'Slow cooker', 'Blender'],
    popularOptions: ['Stovetop', 'Oven', 'Air fryer'],
  },
  {
    id: 'servings',
    label: 'Household size',
    mode: 'single',
    options: ['1', '2', '3–4', '5+'],
    popularOptions: ['1', '2', '3–4', '5+'],
  },
  {
    id: 'cooking_style',
    label: 'Cooking style',
    mode: 'multiple',
    options: ['Quick', 'One-pot', 'Batch cooking', 'Comfort food', 'Fresh & light'],
    popularOptions: ['Quick', 'One-pot', 'Batch cooking'],
  },
] as const;

export type MealPreferenceGroupId = (typeof MEAL_PREFERENCE_GROUPS)[number]['id'];
export type MealPreferences = Partial<Record<MealPreferenceGroupId, string[]>> & {
  custom?: string[];
};

export const PERSISTENT_MEAL_PREFERENCE_IDS = ['cuisine', 'equipment', 'spice_level', 'budget', 'servings'] as const;
export type PersistentMealPreferenceGroupId = (typeof PERSISTENT_MEAL_PREFERENCE_IDS)[number];

export const SESSION_MEAL_PREFERENCE_IDS = ['meal_type', 'cooking_time', 'difficulty', 'cooking_style'] as const;

export const DEFAULT_MEAL_PREFERENCES: MealPreferences = {
  cuisine: ['American'],
  spice_level: ['Medium'],
  budget: ['Budget-friendly'],
  equipment: ['Stovetop', 'Oven'],
  servings: ['2'],
};

export const DEFAULT_SESSION_MEAL_PREFERENCES: MealPreferences = {
  meal_type: ['Dinner'],
  cooking_time: ['Up to 30 min'],
  difficulty: ['Easy'],
};

export function householdSizeBucket(count: number): string {
  const options = MEAL_PREFERENCE_GROUPS.find((group) => group.id === 'servings')?.options;
  const match = (label: string) => options?.find((option) => option === label) ?? label;
  if (count <= 1) return match('1');
  if (count === 2) return match('2');
  if (count <= 4) return match('3–4');
  return match('5+');
}

export function servingsCountFromHousehold(bucket: string | undefined): number {
  if (bucket === '1') return 1;
  if (bucket === '3–4') return 4;
  if (bucket === '5+') return 5;
  return 2;
}

export function toggleMealPreference(
  preferences: MealPreferences,
  groupId: MealPreferenceGroupId,
  option: string,
): MealPreferences {
  const group = MEAL_PREFERENCE_GROUPS.find((item) => item.id === groupId);
  const current = preferences[groupId] ?? [];
  const next = current.includes(option)
    ? current.filter((value) => value !== option)
    : group?.mode === 'single'
      ? [option]
      : [...current, option];
  return { ...preferences, [groupId]: next };
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

function selectionsFor(groupId: MealPreferenceGroupId, value: unknown): string[] {
  const group = MEAL_PREFERENCE_GROUPS.find((item) => item.id === groupId);
  if (!group) return [];
  const allowed = new Set<string>(group.options);
  const picked: string[] = [];
  for (const item of stringList(value)) {
    if (allowed.has(item) && !picked.includes(item)) picked.push(item);
  }
  return group.mode === 'single' ? picked.slice(0, 1) : picked;
}

export function persistentMealPreferences(value: MealPreferences): MealPreferences {
  const next: MealPreferences = {};
  for (const groupId of PERSISTENT_MEAL_PREFERENCE_IDS) {
    const selected = selectionsFor(groupId, value[groupId]);
    if (selected.length > 0) next[groupId] = selected;
  }
  return next;
}

function preferenceRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

/**
 * Drops one-time cooking filters from a saved profile and folds legacy diet tags
 * into the fields Settings still owns. Mediterranean becomes a cuisine.
 * "High protein" nutrition focus becomes the high_protein add-on.
 */
export function normalizeStoredPreferences(
  dietTags: readonly string[],
  mealPreferences: unknown,
  householdSize: number,
): { dietTags: string[]; mealPreferences: MealPreferences; householdSize: number } {
  const source = preferenceRecord(mealPreferences);
  const rawTags = dietTags.map((tag) => tag.trim().toLowerCase()).filter(Boolean);
  const nutritionFocus = stringList(source.nutrition_focus).map((item) => item.toLowerCase());
  const tags = canonicalDietTags([
    ...rawTags.filter((tag) => tag !== 'mediterranean'),
    ...(nutritionFocus.includes('high protein') ? ['high_protein'] : []),
  ]);

  const cuisine = selectionsFor('cuisine', source.cuisine);
  if (rawTags.includes('mediterranean') && !cuisine.some((item) => item.toLowerCase() === 'mediterranean')) {
    cuisine.push('Mediterranean');
  }

  const nextPreferences: MealPreferences = {};
  for (const groupId of PERSISTENT_MEAL_PREFERENCE_IDS) {
    const selected = groupId === 'cuisine' ? cuisine : selectionsFor(groupId, source[groupId]);
    if (selected.length > 0) nextPreferences[groupId] = selected;
  }

  const storedHousehold = Number.isFinite(householdSize) ? Math.round(householdSize) : 2;
  if (!nextPreferences.servings?.[0]) {
    nextPreferences.servings = [householdSizeBucket(Math.min(12, Math.max(1, storedHousehold || 2)))];
  }

  return {
    dietTags: tags,
    mealPreferences: nextPreferences,
    householdSize: servingsCountFromHousehold(nextPreferences.servings[0]),
  };
}

function filledKeys(value: unknown): string[] {
  const source = preferenceRecord(value);
  return Object.keys(source).filter((key) => stringList(source[key]).length > 0);
}

function sameList(left: readonly string[] | undefined, right: readonly string[]): boolean {
  const current = left ?? [];
  return current.length === right.length && current.every((item, index) => item === right[index]);
}

/** True when a saved profile still has legacy keys or values we no longer keep. */
export function storedPreferencesDiffer(
  dietTags: readonly string[],
  mealPreferences: unknown,
  householdSize: number,
): boolean {
  const normalized = normalizeStoredPreferences(dietTags, mealPreferences, householdSize);
  if (normalized.householdSize !== householdSize) return true;
  if (!sameList(normalized.dietTags, dietTags)) return true;
  const rawKeys = filledKeys(mealPreferences);
  const nextKeys = filledKeys(normalized.mealPreferences);
  if (rawKeys.length !== nextKeys.length || rawKeys.some((key) => !nextKeys.includes(key))) return true;
  return nextKeys.some((key) => !sameList(normalized.mealPreferences[key as MealPreferenceGroupId], stringList(preferenceRecord(mealPreferences)[key])));
}
