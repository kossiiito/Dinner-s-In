import { DIET_OPTIONS } from '@/features/preferences/dietTags';
import type { PersistentMealPreferenceGroupId } from '@/features/preferences/mealPreferences';

export { ONBOARDING_GOALS } from '@/features/onboarding/goals';

export const ONBOARDING_DIETS = DIET_OPTIONS;

export const ONBOARDING_ALLERGENS = [
  'Peanuts',
  'Tree nuts',
  'Dairy',
  'Eggs',
  'Shellfish',
  'Soy',
  'Wheat',
  'Fish',
  'Sesame',
] as const;

export const ONBOARDING_COOKING_GROUP_IDS = [
  'cuisine',
  'spice_level',
  'servings',
  'equipment',
  'budget',
] as const satisfies readonly PersistentMealPreferenceGroupId[];

export function labelsForIds(
  ids: readonly string[],
  options: readonly { id: string; label: string }[],
  emptyLabel: string,
): string {
  if (ids.length === 0) return emptyLabel;
  return ids.map((id) => options.find((option) => option.id === id)?.label ?? id).join(', ');
}

export function labelsForValues(values: readonly string[], emptyLabel: string): string {
  if (values.length === 0) return emptyLabel;
  return values.join(', ');
}
