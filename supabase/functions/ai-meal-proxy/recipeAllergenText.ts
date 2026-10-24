import type { PantryInput } from './safePantry.ts';

type AllergenRecipe = {
  title?: unknown;
  ingredients?: Array<{ name?: unknown; notes?: unknown } | null> | null;
  steps?: unknown;
};

/** Title, each ingredient name, its notes, and the steps. */
export function recipeAllergenTextFields(recipe: AllergenRecipe): string[] {
  const ingredients = Array.isArray(recipe?.ingredients) ? recipe.ingredients : [];
  const steps = Array.isArray(recipe?.steps) ? recipe.steps : [];
  return [
    ...ingredients.flatMap((ingredient) => [
      typeof ingredient?.name === 'string' ? ingredient.name : '',
      typeof ingredient?.notes === 'string' ? ingredient.notes : '',
    ]),
    typeof recipe?.title === 'string' ? recipe.title : '',
    ...steps.filter((step): step is string => typeof step === 'string'),
  ].filter(Boolean);
}

export function logExcludedPantry(excluded: readonly PantryInput[]): void {
  if (excluded.length === 0) return;
  console.info('safePantry excluded', excluded.length);
}
