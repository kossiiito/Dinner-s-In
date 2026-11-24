export type RecipeRequestGate = {
  userId: string | null | undefined;
  ingredientCount: number;
  restrictionsReady: boolean;
};

/**
 * ai-meal-proxy only knows the child profiles and dinner share the client sends,
 * so a request made before they load would silently drop those allergens.
 */
export function canRequestRecipe({ userId, ingredientCount, restrictionsReady }: RecipeRequestGate): boolean {
  return Boolean(userId) && ingredientCount > 0 && restrictionsReady;
}
