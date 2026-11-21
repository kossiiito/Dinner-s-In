import type { IngredientRow, MetricUnit, UsDisplayHint } from './recipePool.types.ts';

/** US legal cup, tablespoon, teaspoon, and fluid ounce in millilitres. */
export const CUP_ML = 236.588;
export const TBSP_ML = 14.787;
export const TSP_ML = 4.929;
export const FL_OZ_ML = 29.574;
export const PINT_ML = 473.176;
export const QUART_ML = 946.353;
/** Spec lists quart and not gallon; a US gallon is four of those quarts. */
export const GALLON_ML = QUART_ML * 4;
export const OZ_G = 28.3495;
export const LB_G = 453.592;
/** US butter stick. Other sticks stay a count. */
export const BUTTER_STICK_G = 113;

const PIECE_SIZE_SCALE = { small: 0.75, medium: 1, large: 1.25 } as const;

const VOLUME_ML: Readonly<Record<string, number>> = {
  cup: CUP_ML,
  tbsp: TBSP_ML,
  tsp: TSP_ML,
  fl_oz: FL_OZ_ML,
  pint: PINT_ML,
  quart: QUART_ML,
  gallon: GALLON_ML,
};

export interface MetricInput {
  quantity: { kind: 'exact'; value: number } | { kind: 'range'; min: number; max: number } | null;
  unit: string | null;
  canSizeOz: number | null;
  sizeModifier: 'small' | 'medium' | 'large' | null;
  foodCore: string;
}

export interface MetricAmount {
  amount: number | null;
  unit: MetricUnit | null;
  hint: UsDisplayHint | null;
}

/** recipe_ingredients.amount is numeric(10, 3). */
function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function midpoint(quantity: MetricInput['quantity']): number | null {
  if (!quantity) return null;
  const value = quantity.kind === 'exact' ? quantity.value : (quantity.min + quantity.max) / 2;
  return value > 0 ? value : null;
}

function hintFor(unit: string): UsDisplayHint | null {
  if (
    unit === 'cup' ||
    unit === 'tbsp' ||
    unit === 'tsp' ||
    unit === 'fl_oz' ||
    unit === 'oz' ||
    unit === 'lb' ||
    unit === 'piece' ||
    unit === 'pinch'
  ) {
    return unit;
  }
  return null;
}

function isLiquidOunce(unit: string | null, ingredient: IngredientRow | undefined): boolean {
  return (
    unit === 'oz' &&
    ingredient != null &&
    ingredient.density_g_per_ml != null &&
    ingredient.density_g_per_ml > 0 &&
    ingredient.category === 'liquid'
  );
}

function isButter(foodCore: string, ingredient: IngredientRow | undefined): boolean {
  if (/\b(?:butter|margarine)\b/.test(foodCore)) return true;
  if (!ingredient) return false;
  return /\b(?:butter|margarine)\b/.test(
    `${ingredient.slug} ${ingredient.display_name} ${ingredient.category}`.toLowerCase(),
  );
}

export function toMetric(line: MetricInput, ingredient: IngredientRow | undefined): MetricAmount {
  const qty = midpoint(line.quantity);
  if (qty == null || !line.unit) return { amount: null, unit: null, hint: null };

  // Ounces of a catalog liquid are fluid ounces. Weight ounces stay grams.
  const unit = isLiquidOunce(line.unit, ingredient) ? 'fl_oz' : line.unit;
  const perMl = VOLUME_ML[unit];
  if (perMl != null) return { amount: round3(qty * perMl), unit: 'ml', hint: hintFor(unit) };

  if (unit === 'oz') return { amount: round3(qty * OZ_G), unit: 'g', hint: 'oz' };
  if (unit === 'lb') return { amount: round3(qty * LB_G), unit: 'g', hint: 'lb' };
  if (unit === 'g') return { amount: round3(qty), unit: 'g', hint: null };
  if (unit === 'kg') return { amount: round3(qty * 1000), unit: 'g', hint: null };
  if (unit === 'ml') return { amount: round3(qty), unit: 'ml', hint: null };
  if (unit === 'l') return { amount: round3(qty * 1000), unit: 'ml', hint: null };
  if (unit === 'stick' && isButter(line.foodCore, ingredient)) {
    return { amount: round3(qty * BUTTER_STICK_G), unit: 'g', hint: null };
  }
  if (unit === 'can' && line.canSizeOz != null && line.canSizeOz > 0) {
    return { amount: round3(qty * line.canSizeOz * OZ_G), unit: 'g', hint: null };
  }
  if (unit === 'pinch') return { amount: round3(qty), unit: 'piece', hint: 'pinch' };
  if (unit === 'piece' || unit === 'clove' || unit === 'stick' || unit === 'can' || unit === 'dash') {
    return { amount: round3(qty), unit: 'piece', hint: unit === 'piece' ? 'piece' : null };
  }
  return { amount: null, unit: null, hint: null };
}

export function massGrams(line: MetricInput, ingredient: IngredientRow | undefined): number {
  const metric = toMetric(line, ingredient);
  if (metric.amount == null || metric.unit == null) return 0;
  if (metric.unit === 'g') return metric.amount;
  if (metric.unit === 'ml') {
    const density = ingredient?.density_g_per_ml;
    return density != null && density > 0 ? metric.amount * density : 0;
  }
  const each = ingredient?.grams_per_piece;
  if (each == null || each <= 0) return 0;
  const scale = line.sizeModifier ? PIECE_SIZE_SCALE[line.sizeModifier] : 1;
  return metric.amount * each * scale;
}
