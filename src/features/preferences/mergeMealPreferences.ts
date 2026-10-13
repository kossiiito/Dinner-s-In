import { RECIPE_KEYWORDS, type RecipeKeyword } from '@/features/suggestions/hooks/useSuggestionsQuery';

import {
  PERSISTENT_MEAL_PREFERENCE_IDS,
  SESSION_MEAL_PREFERENCE_IDS,
  type MealPreferences,
} from '@/features/preferences/mealPreferences';

function filled(values: string[] | undefined): string[] | undefined {
  const next = (values ?? []).map((value) => value.trim()).filter(Boolean);
  return next.length > 0 ? next : undefined;
}

/** Profile defaults plus this Ideas session. Missing session fields do not erase saved defaults. */
export function mergeMealPreferences(persistent: MealPreferences, session: MealPreferences): MealPreferences {
  const merged: MealPreferences = {};
  for (const groupId of PERSISTENT_MEAL_PREFERENCE_IDS) {
    const selected = filled(persistent[groupId]);
    if (selected) merged[groupId] = selected;
  }
  for (const groupId of SESSION_MEAL_PREFERENCE_IDS) {
    const selected = filled(session[groupId]);
    if (selected) merged[groupId] = selected;
  }
  const custom = filled(session.custom);
  if (custom) merged.custom = custom;
  return merged;
}

export function keywordsForDietTags(tags: readonly string[]): RecipeKeyword[] {
  const allowed = new Set<string>(RECIPE_KEYWORDS);
  return tags.filter((tag): tag is RecipeKeyword => allowed.has(tag));
}
