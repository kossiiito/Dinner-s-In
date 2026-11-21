import { assertEquals } from 'jsr:@std/assert@1';

import { poolRecipeToBody, POOL_NUTRITION_DISCLAIMER } from './poolRecipeToBody.ts';
import { CUP_ML } from './units.ts';

const recipe = {
  id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  title: '  Rice bowl  ',
  servings: 2,
  totalMinutes: 25,
  steps: ['Simmer the rice.', ''],
  nutrition: null,
};

Deno.test('pool body matches the recipe fields the app already reads', () => {
  const body = poolRecipeToBody({
    recipe: {
      ...recipe,
      nutrition: { calories: 120.04, protein_g: 4, carbs_g: 20, fat_g: 2, fiber_g: 1 },
    },
    lines: [{
      displayName: 'Rice',
      amount: CUP_ML,
      unit: 'ml',
      isToTaste: false,
      preparation: 'rinsed',
      hint: null,
      familySlug: 'rice',
    }, {
      displayName: 'Salt',
      amount: null,
      unit: null,
      isToTaste: true,
      preparation: null,
      hint: null,
      familySlug: 'salt',
    }],
    pantryFamilySlugs: new Set(['rice']),
    illustrationUrl: 'https://example.test/plate.jpg',
  });
  assertEquals(body, {
    title: 'Rice bowl',
    minutes: 25,
    servings: 2,
    ingredients: [
      { name: 'Rice', amount: 1, unit: 'cup', from_pantry: true, notes: 'rinsed' },
      { name: 'Salt', amount: 0, unit: '', from_pantry: false, notes: null },
    ],
    steps: ['Simmer the rice.'],
    nutrition_disclaimer: POOL_NUTRITION_DISCLAIMER,
    nutrition_per_100g: { calories: 120, protein_g: 4, carbs_g: 20, fat_g: 2, fiber_g: 1 },
    illustration_url: 'https://example.test/plate.jpg',
    poolRecipeId: recipe.id,
    source: 'pool',
  });
});

Deno.test('missing or incomplete nutrition is omitted', () => {
  const missing = poolRecipeToBody({
    recipe,
    lines: [{
      displayName: 'Rice',
      amount: 1,
      unit: 'piece',
      isToTaste: false,
      preparation: null,
      hint: null,
      familySlug: null,
    }],
    pantryFamilySlugs: new Set(),
  });
  assertEquals(missing?.nutrition_per_100g, undefined);
  assertEquals(missing?.illustration_url, undefined);

  const incomplete = poolRecipeToBody({
    recipe: { ...recipe, nutrition: { calories: 10 } },
    lines: [{
      displayName: 'Rice',
      amount: 1,
      unit: 'piece',
      isToTaste: false,
      preparation: null,
      hint: null,
      familySlug: null,
    }],
    pantryFamilySlugs: new Set(),
  });
  assertEquals(incomplete?.nutrition_per_100g, undefined);
});

Deno.test('a recipe without steps is not servable', () => {
  assertEquals(poolRecipeToBody({
    recipe: { ...recipe, steps: [] },
    lines: [{
      displayName: 'Rice',
      amount: 1,
      unit: 'piece',
      isToTaste: false,
      preparation: null,
      hint: null,
      familySlug: null,
    }],
    pantryFamilySlugs: new Set(),
  }), null);
});
