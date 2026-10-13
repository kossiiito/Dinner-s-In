import type { ActivityLevel, MacroTargets, NutritionGoal, NutritionProfileInput, Sex } from '@/features/nutrition/types';

// Mifflin-St Jeor BMR + activity multiplier + goal calorie/protein adjustment.
// This is a sensible general-purpose estimate, not medical advice — see NUTRITION_DISCLAIMER.
const ACTIVITY_MULTIPLIERS: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
};

const GOAL_CALORIE_ADJUSTMENT: Record<NutritionGoal, number> = {
  lose_weight: -500,
  maintain: 0,
  gain_muscle: 300,
};

// Higher protein-per-kg for cutting (preserve muscle) and bulking (support growth).
const GOAL_PROTEIN_PER_KG: Record<NutritionGoal, number> = {
  lose_weight: 1.8,
  maintain: 1.6,
  gain_muscle: 2.0,
};

const FAT_PERCENT_OF_CALORIES = 0.25;
const MIN_CALORIES = 1200;

// Midpoint of the male (+5) and female (-161) Mifflin-St Jeor constants.
const SEX_BMR_CONSTANT: Record<Sex, number> = {
  male: 5,
  female: -161,
  unspecified: -78,
};

export function calculateMacroTargets(input: NutritionProfileInput): MacroTargets {
  const { heightCm, weightKg, sex, age, goal, activityLevel } = input;

  const bmr = 10 * weightKg + 6.25 * heightCm - 5 * age + SEX_BMR_CONSTANT[sex];

  const tdee = bmr * ACTIVITY_MULTIPLIERS[activityLevel];
  const calories = Math.max(MIN_CALORIES, Math.round(tdee + GOAL_CALORIE_ADJUSTMENT[goal]));

  const proteinG = Math.round(GOAL_PROTEIN_PER_KG[goal] * weightKg);
  const fatG = Math.round((calories * FAT_PERCENT_OF_CALORIES) / 9);
  const remainingCalories = Math.max(0, calories - proteinG * 4 - fatG * 9);
  const carbsG = Math.round(remainingCalories / 4);

  return { calories, proteinG, carbsG, fatG };
}
