import {
  ALLERGEN_KEYWORDS,
  DERIVED_ALLERGEN_TERMS,
  findAllergenViolations,
  isRecipeSafeForRestrictions,
  mergeAllergenRestrictions,
} from '@/features/safety/allergenValidator';
import {
  ALLERGEN_KEYWORDS as SERVER_ALLERGEN_KEYWORDS,
  DERIVED_ALLERGEN_TERMS as SERVER_DERIVED_ALLERGEN_TERMS,
} from '../../../../supabase/functions/ai-meal-proxy/safePantry';

describe('allergenValidator', () => {
  test('flags an ingredient that matches an allergen synonym', () => {
    expect(findAllergenViolations(['peanut butter', 'rice'], ['peanuts'])).toEqual([
      'peanuts → peanut butter',
    ]);
  });

  test('returns no violations when restrictions or ingredients are empty', () => {
    expect(findAllergenViolations(['flour'], [])).toEqual([]);
    expect(findAllergenViolations([], ['gluten'])).toEqual([]);
  });

  test('does not treat an unrelated word as a match', () => {
    expect(findAllergenViolations(['peas'], ['peanuts'])).toEqual([]);
  });

  test('rejects a recipe whose title or ingredients contain a restricted allergen', () => {
    const recipe = {
      title: 'Garden salad',
      ingredients: [{ name: 'almonds', amount: 10, unit: 'g' }],
      steps: ['Toss the greens.'],
    };

    expect(isRecipeSafeForRestrictions(recipe, ['almonds'])).toBe(false);
    expect(isRecipeSafeForRestrictions(recipe, ['peanuts'])).toBe(true);
  });

  test('shellfish matches shrimp scampi and not salmon', () => {
    expect(findAllergenViolations(['Shrimp scampi'], ['Shellfish']).length).toBeGreaterThan(0);
    expect(findAllergenViolations(['Grilled salmon'], ['Shellfish'])).toEqual([]);
  });

  test('maps milk, eggs, and wheat onto foods that do not share the label', () => {
    expect(findAllergenViolations(['Paneer tikka'], ['Milk']).length).toBeGreaterThan(0);
    expect(findAllergenViolations(['Mayonnaise'], ['Eggs']).length).toBeGreaterThan(0);
    expect(findAllergenViolations(['Soy sauce'], ['Wheat']).length).toBeGreaterThan(0);
  });

  test('matches the server allergen tables', () => {
    expect(ALLERGEN_KEYWORDS).toEqual(SERVER_ALLERGEN_KEYWORDS);
    expect(DERIVED_ALLERGEN_TERMS).toEqual(SERVER_DERIVED_ALLERGEN_TERMS);
  });

  test('merges allergen lists without empty or duplicate entries', () => {
    expect(mergeAllergenRestrictions([' peanuts '], undefined, ['peanuts', 'gluten', ''])).toEqual([
      'peanuts',
      'gluten',
    ]);
  });
});
