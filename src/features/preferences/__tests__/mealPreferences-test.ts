import { toggleDietTag } from '@/features/preferences/dietTags';
import { keywordsForDietTags, mergeMealPreferences } from '@/features/preferences/mergeMealPreferences';
import {
  MEAL_PREFERENCE_GROUPS,
  normalizeStoredPreferences,
  storedPreferencesDiffer,
} from '@/features/preferences/mealPreferences';

describe('mergeMealPreferences', () => {
  test('keeps profile defaults when the session is empty', () => {
    const merged = mergeMealPreferences({ cuisine: ['American'], servings: ['2'] }, {});
    expect(merged).toEqual({ cuisine: ['American'], servings: ['2'] });
    expect(Object.values(merged).every((value) => value !== undefined)).toBe(true);
    expect('cooking_time' in merged).toBe(false);
  });

  test('adds session filters without erasing cuisine', () => {
    expect(
      mergeMealPreferences(
        { cuisine: ['Italian'], equipment: ['Oven'] },
        { cooking_time: ['Up to 15 min'], meal_type: ['Breakfast'], cuisine: ['Mexican'] },
      ),
    ).toEqual({
      cuisine: ['Italian'],
      equipment: ['Oven'],
      meal_type: ['Breakfast'],
      cooking_time: ['Up to 15 min'],
    });
  });

  test('omits blank session values', () => {
    const merged = mergeMealPreferences({ cuisine: ['American'] }, { cooking_time: [], custom: ['  '] });
    expect(merged).toEqual({ cuisine: ['American'] });
  });
});

describe('keywordsForDietTags', () => {
  test('keeps combinable diet keywords and drops cuisine tags', () => {
    expect(keywordsForDietTags(['vegan', 'high_protein', 'mediterranean'])).toEqual(['vegan', 'high_protein']);
    expect(keywordsForDietTags(['keto', 'pescatarian', 'gluten_free'])).toEqual([
      'keto',
      'pescatarian',
      'gluten_free',
    ]);
  });
});

describe('normalizeStoredPreferences', () => {
  test('lists household sizes from 1 upward', () => {
    const servings = MEAL_PREFERENCE_GROUPS.find((group) => group.id === 'servings');
    expect([...(servings?.options ?? [])]).toEqual(['1', '2', '3–4', '5+']);
  });

  test('moves Mediterranean into cuisine and drops one-time cooking filters', () => {
    const stored = {
      cuisine: ['American'],
      cooking_time: ['Up to 30 min'],
      meal_type: ['Dinner'],
      nutrition_focus: ['High protein'],
    };
    const normalized = normalizeStoredPreferences(['mediterranean', 'vegan', 'gluten_free'], stored, 3);
    expect(normalized.dietTags).toEqual(['vegan', 'high_protein', 'gluten_free']);
    expect(normalized.mealPreferences.cuisine).toEqual(['American', 'Mediterranean']);
    expect(normalized.mealPreferences.cooking_time).toBeUndefined();
    expect(normalized.householdSize).toBe(4);
    expect(storedPreferencesDiffer(['mediterranean', 'vegan', 'gluten_free'], stored, 3)).toBe(true);
    expect(
      storedPreferencesDiffer(normalized.dietTags, normalized.mealPreferences, normalized.householdSize),
    ).toBe(false);
  });

  test('keeps the first saved identity when older profiles selected several', () => {
    expect(normalizeStoredPreferences(['keto', 'vegan'], { servings: ['1'] }, 1).dietTags).toEqual(['keto']);
  });
});

describe('toggleDietTag', () => {
  test('clears the identity and keeps add-ons', () => {
    expect(toggleDietTag(['vegan', 'gluten_free', 'high_protein'], 'none')).toEqual([
      'high_protein',
      'gluten_free',
    ]);
  });
});
