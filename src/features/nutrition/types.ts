export type Sex = 'male' | 'female' | 'unspecified';
export type NutritionGoal = 'lose_weight' | 'maintain' | 'gain_muscle';
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active';

export type NutritionProfileInput = {
  heightCm: number;
  weightKg: number;
  sex: Sex;
  age: number;
  goal: NutritionGoal;
  activityLevel: ActivityLevel;
};

export type MacroTargets = {
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
};

export type NutritionLogSource = 'favorite' | 'free_text';

export type NutritionLogEntry = {
  id: string;
  loggedDate: string;
  source: NutritionLogSource;
  recipeId?: string | null;
  label: string;
  grams?: number | null;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  createdAt: string;
};
