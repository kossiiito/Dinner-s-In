import {
  scaleFavoriteNutrition,
  TYPICAL_PORTION_GRAMS,
} from '@/features/nutrition/utils/scaleFavoriteNutrition';

const per100g = {
  calories: 200,
  protein_g: 20,
  carbs_g: 15,
  fat_g: 8,
};

describe('scaleFavoriteNutrition', () => {
  test('returns zeros for zero grams', () => {
    expect(scaleFavoriteNutrition(0, per100g)).toEqual({
      calories: 0,
      protein_g: 0,
      carbs_g: 0,
      fat_g: 0,
    });
  });

  test('keeps the per-100g values at 100 g', () => {
    expect(scaleFavoriteNutrition(100, per100g)).toEqual(per100g);
  });

  test('scales a typical portion', () => {
    expect(TYPICAL_PORTION_GRAMS).toBe(350);
    expect(scaleFavoriteNutrition(TYPICAL_PORTION_GRAMS, per100g)).toEqual({
      calories: 700,
      protein_g: 70,
      carbs_g: 52.5,
      fat_g: 28,
    });
  });
});
