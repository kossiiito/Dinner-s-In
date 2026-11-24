import { canRequestRecipe } from '@/features/suggestions/utils/generationGate';

const ready = { userId: 'user-1', ingredientCount: 3, restrictionsReady: true };

describe('canRequestRecipe', () => {
  test('allows a request once the user, ingredients and restrictions are ready', () => {
    expect(canRequestRecipe(ready)).toBe(true);
  });

  test('blocks while allergen restrictions are loading or failed to load', () => {
    expect(canRequestRecipe({ ...ready, restrictionsReady: false })).toBe(false);
  });

  test('unblocks when restrictions move from loading to ready', () => {
    const loading = { ...ready, restrictionsReady: false };
    expect(canRequestRecipe(loading)).toBe(false);
    expect(canRequestRecipe({ ...loading, restrictionsReady: true })).toBe(true);
  });

  test('blocks without a user or with an empty pantry', () => {
    expect(canRequestRecipe({ ...ready, userId: null })).toBe(false);
    expect(canRequestRecipe({ ...ready, userId: '' })).toBe(false);
    expect(canRequestRecipe({ ...ready, ingredientCount: 0 })).toBe(false);
  });
});
