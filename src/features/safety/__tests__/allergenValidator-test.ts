import {
  findAllergenViolations,
  isRecipeSafeForRestrictions,
  mergeAllergenRestrictions,
} from '@/features/safety/allergenValidator';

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

  test('merges allergen lists without empty or duplicate entries', () => {
    expect(mergeAllergenRestrictions([' peanuts '], undefined, ['peanuts', 'gluten', ''])).toEqual([
      'peanuts',
      'gluten',
    ]);
  });
});
