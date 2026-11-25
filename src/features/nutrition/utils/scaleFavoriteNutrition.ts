import type { NutritionPer100g } from '@/features/suggestions/hooks/useSuggestionsQuery';

/** Rough cooked portion offered as a quick pick when logging a meal. */
export const TYPICAL_PORTION_GRAMS = 350;

export type ScaledFavoriteNutrition = {
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
};

function roundMacro(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Scales per-100g nutrition to the grams eaten. Matches the nutrition log insert. */
export function scaleFavoriteNutrition(
  grams: number,
  per100g: Pick<NutritionPer100g, 'calories' | 'protein_g' | 'carbs_g' | 'fat_g'>,
): ScaledFavoriteNutrition {
  const ratio = grams / 100;
  return {
    calories: Math.round(per100g.calories * ratio),
    protein_g: roundMacro(per100g.protein_g * ratio),
    carbs_g: roundMacro(per100g.carbs_g * ratio),
    fat_g: roundMacro(per100g.fat_g * ratio),
  };
}
