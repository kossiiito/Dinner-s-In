import type { MealRecipe } from '@/features/suggestions/hooks/useSuggestionsQuery';

/** Snapshot passed as route params: everything cook mode shows plus what Done needs. */
export type CookModeRecipe = Pick<
  MealRecipe,
  'id' | 'title' | 'servings' | 'nutrition_per_100g' | 'steps' | 'ingredients' | 'poolRecipeId'
>;

export type CookModeParams = {
  recipe: CookModeRecipe;
  sessionId: string | null;
};
