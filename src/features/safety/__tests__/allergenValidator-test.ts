import {
  ALLERGEN_KEYWORDS,
  DERIVED_ALLERGEN_TERMS,
  findAllergenViolations,
  isRecipeSafeForRestrictions,
  mergeAllergenRestrictions,
  recipeTextFields,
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

  test.each([
    ['Gluten', 'Breadcrumbs'],
    ['Fish', 'Anchovies'],
    ['Dairy', 'млякото'],
    ['мляко', 'Добавете млякото'],
    ['Eggs', 'яйцата'],
    ['Shellfish', 'скаридите'],
    ['Tree nuts', 'орехите'],
    ['Dairy', 'сиренето'],
    ['Gluten', 'пшеницата'],
    ['Gluten', 'Овесено мляко'],
    ['Gluten', 'овесена каша'],
    ['Gluten', 'овесени ядки'],
    ['Gluten', 'Breaded chicken'],
  ])('%s matches the inflected or compound form %s', (restriction, text) => {
    expect(findAllergenViolations([text], [restriction])).toEqual([`${restriction} → ${text}`]);
  });

  test.each([
    ['Dairy', ['Mascarpone', 'Halloumi', 'Kefir', 'Sodium caseinate', 'Gouda', 'Vanilla custard', 'бяло сирене', 'кефир']],
    ['Gluten', ['Rolled oats', 'Egg noodles', 'Flour tortilla', 'Crackers', 'Beer', 'Spelt', 'Panko', 'кускус']],
    ['Tree nuts', ['Печени ядки']],
    ['Fish', ['аншоа', 'Smoked mackerel']],
    ['Eggs', ['Vanilla custard']],
  ])('%s covers the audit vocabulary', (restriction, foods) => {
    expect(findAllergenViolations(foods, [restriction])).toHaveLength(foods.length);
  });

  test('Bulgarian labels for gluten and nuts expand to the whole group', () => {
    expect(findAllergenViolations(['хляб'], ['глутен'])).toEqual(['глутен → хляб']);
    expect(findAllergenViolations(['бадеми'], ['ядки'])).toEqual(['ядки → бадеми']);
  });

  test('a food that only may contain an allergen does not widen a user label', () => {
    expect(findAllergenViolations(['Bread', 'Pasta'], ['Beer'])).toEqual([]);
    expect(findAllergenViolations(['Beer'], ['Beer'])).toEqual(['Beer → Beer']);
  });

  test.each([
    ['Dairy', 'Butternut squash'],
    ['Eggs', 'Eggplant'],
    ['Tree nuts', 'Coconut'],
    ['Gluten', 'Breadfruit'],
    ['Dairy', 'Cheesecloth'],
    ['Shellfish', 'Crabapple'],
    ['Gluten', 'Tomato paste'],
    ['Dairy', 'маслини'],
    ['Fish', 'Тонове'],
  ])('%s does not match %s', (restriction, text) => {
    expect(findAllergenViolations([text], [restriction])).toEqual([]);
  });

  test('matches the server allergen tables', () => {
    expect(ALLERGEN_KEYWORDS).toEqual(SERVER_ALLERGEN_KEYWORDS);
    expect(DERIVED_ALLERGEN_TERMS).toEqual(SERVER_DERIVED_ALLERGEN_TERMS);
  });

  test('checks ingredient notes and leaves the rest of the recipe unread', () => {
    const dairy = {
      title: 'Tomato pasta',
      ingredients: [{ name: 'pasta', notes: 'with parmesan' }],
      steps: ['Boil the pasta.'],
    };
    expect(recipeTextFields(dairy)).toEqual([
      'pasta',
      'with parmesan',
      'Tomato pasta',
      'Boil the pasta.',
    ]);
    expect(findAllergenViolations(recipeTextFields(dairy), ['Dairy'])).toEqual([
      'Dairy → with parmesan',
    ]);

    const chopped = {
      title: 'Tomato pasta',
      ingredients: [{ name: 'pasta', notes: 'chopped' }],
      steps: ['Boil the pasta.'],
    };
    expect(findAllergenViolations(recipeTextFields(chopped), ['Dairy'])).toEqual([]);

    const salad = {
      title: 'Tomato pasta',
      ingredients: [{ name: 'pasta', notes: 'for the salad' }],
      steps: ['Boil the pasta.'],
    };
    expect(findAllergenViolations(recipeTextFields(salad), ['Dairy'])).toEqual([]);

    const shrimp = {
      title: 'Rice bowl',
      ingredients: [{ name: 'rice', notes: 'shrimp' }],
      steps: ['Simmer the rice.'],
    };
    expect(findAllergenViolations(recipeTextFields(shrimp), ['Shellfish'])).toEqual([
      'Shellfish → shrimp',
    ]);

    const salmon = {
      title: 'Rice bowl',
      ingredients: [{ name: 'rice', notes: 'salmon' }],
      steps: ['Simmer the rice.'],
    };
    expect(findAllergenViolations(recipeTextFields(salmon), ['Shellfish'])).toEqual([]);

    const disclaimerOnly = {
      title: 'Tomato pasta',
      ingredients: [{ name: 'pasta', notes: 'chopped' }],
      steps: ['Boil the pasta.'],
      nutrition_disclaimer: 'contains parmesan',
    };
    expect(recipeTextFields(disclaimerOnly)).toEqual([
      'pasta',
      'chopped',
      'Tomato pasta',
      'Boil the pasta.',
    ]);
    expect(isRecipeSafeForRestrictions(disclaimerOnly, ['Dairy'])).toBe(true);
  });

  test('merges allergen lists without empty or duplicate entries', () => {
    expect(mergeAllergenRestrictions([' peanuts '], undefined, ['peanuts', 'gluten', ''])).toEqual([
      'peanuts',
      'gluten',
    ]);
  });
});
