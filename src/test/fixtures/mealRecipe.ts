import type { MealRecipe } from '@/features/suggestions/hooks/useSuggestionsQuery';

/** Canned recipe returned by the mocked `ai-meal-proxy` function. */
export const sampleMealRecipe: MealRecipe = {
  id: 'recipe-test-1',
  title: 'Tomato eggs',
  minutes: 15,
  servings: 2,
  ingredients: [
    { name: 'eggs', amount: 2, unit: 'pcs', from_pantry: true },
    { name: 'tomato', amount: 1, unit: 'pcs', from_pantry: true },
  ],
  steps: ['Beat the eggs.', 'Cook with tomato.'],
  nutrition_disclaimer: 'Estimate only, not medical advice.',
  nutrition_per_100g: {
    calories: 140,
    protein_g: 10.4,
    carbs_g: 4.2,
    fat_g: 9,
  },
};
