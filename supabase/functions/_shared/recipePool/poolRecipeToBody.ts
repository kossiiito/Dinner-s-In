import type { MetricUnit, UsDisplayHint } from './recipePool.types.ts';
import { usDisplay } from './usDisplay.ts';

/** Same sentence the AI path stores on every recipe. */
export const POOL_NUTRITION_DISCLAIMER = 'Informational estimate only; not medical advice.';

export interface PoolBodyLine {
  displayName: string;
  amount: number | null;
  unit: MetricUnit | null;
  isToTaste: boolean;
  preparation: string | null;
  hint: UsDisplayHint | null;
  familySlug: string | null;
}

export interface PoolBodyRecipe {
  id: string;
  title: string;
  servings: number | null;
  totalMinutes: number | null;
  steps: readonly unknown[];
  nutrition: unknown;
}

export interface PoolRecipeIngredient {
  name: string;
  amount: number;
  unit: string;
  from_pantry: boolean;
  notes: string | null;
}

export interface PoolNutrition {
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g?: number;
  sugar_g?: number;
}

export interface PoolRecipeBody {
  title: string;
  minutes?: number;
  servings?: number;
  ingredients: PoolRecipeIngredient[];
  steps: string[];
  nutrition_disclaimer: string;
  nutrition_per_100g?: PoolNutrition;
  illustration_url?: string;
  poolRecipeId: string;
  source: 'pool';
}

export function poolRecipeToBody(input: {
  recipe: PoolBodyRecipe;
  lines: readonly PoolBodyLine[];
  pantryFamilySlugs: ReadonlySet<string>;
  illustrationUrl?: string | null;
}): PoolRecipeBody | null {
  const title = input.recipe.title.trim();
  const steps = input.recipe.steps.filter((step): step is string => typeof step === 'string' && step.trim().length > 0);
  const ingredients = input.lines.flatMap((line) => {
    const name = line.displayName.trim();
    if (!name) return [];
    const shown = usDisplay({
      amount: line.amount,
      unit: line.unit,
      isToTaste: line.isToTaste,
      hint: line.hint,
    });
    const preparation = line.preparation?.trim() ?? '';
    return [{
      name,
      amount: shown.amount,
      unit: shown.unit,
      from_pantry: line.familySlug != null && input.pantryFamilySlugs.has(line.familySlug),
      notes: preparation.length > 0 ? preparation : null,
    }];
  });
  if (title.length < 3 || steps.length === 0 || ingredients.length === 0) return null;

  const body: PoolRecipeBody = {
    title,
    ingredients,
    steps: steps.map((step) => step.trim()),
    nutrition_disclaimer: POOL_NUTRITION_DISCLAIMER,
    poolRecipeId: input.recipe.id,
    source: 'pool',
  };
  const minutes = wholeNumber(input.recipe.totalMinutes, 1, 720);
  const servings = wholeNumber(input.recipe.servings, 1, 12);
  if (minutes != null) body.minutes = minutes;
  if (servings != null) body.servings = servings;
  const nutrition = readNutrition(input.recipe.nutrition);
  if (nutrition) body.nutrition_per_100g = nutrition;
  const illustration = input.illustrationUrl?.trim() ?? '';
  if (illustration.length > 0) body.illustration_url = illustration;
  return body;
}

function wholeNumber(value: number | null, min: number, max: number): number | null {
  if (value == null || !Number.isInteger(value) || value < min || value > max) return null;
  return value;
}

function readNutrition(value: unknown): PoolNutrition | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const calories = nutritionNumber(record.calories);
  const protein = nutritionNumber(record.protein_g);
  const carbs = nutritionNumber(record.carbs_g);
  const fat = nutritionNumber(record.fat_g);
  if (calories == null || protein == null || carbs == null || fat == null) return null;
  const nutrition: PoolNutrition = {
    calories,
    protein_g: protein,
    carbs_g: carbs,
    fat_g: fat,
  };
  if ('fiber_g' in record) {
    const fiber = nutritionNumber(record.fiber_g);
    if (fiber == null) return null;
    nutrition.fiber_g = fiber;
  }
  if ('sugar_g' in record) {
    const sugar = nutritionNumber(record.sugar_g);
    if (sugar == null) return null;
    nutrition.sugar_g = sugar;
  }
  return nutrition;
}

function nutritionNumber(value: unknown): number | null {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : Number.NaN;
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return Math.round(parsed * 10) / 10;
}
