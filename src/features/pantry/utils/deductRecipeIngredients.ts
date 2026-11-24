import type { PantryItem } from '@/features/pantry/state/pantryStore';
import type { RecipeIngredient } from '@/features/suggestions/hooks/useSuggestionsQuery';
import { isBaselineStaple } from '@/shared/constants/spices';

export type PlannedDeduction =
  | { pantryItemId: string; action: 'remove'; name: string }
  | { pantryItemId: string; action: 'update'; name: string; newQuantity: number };

export type DeductionPlan = {
  actions: PlannedDeduction[];
  skipped: string[];
};

function normalizeName(name: string): string {
  return name.trim().toLowerCase();
}

function nameTokens(name: string): string[] {
  return normalizeName(name).match(/[\p{L}\p{N}]+/gu) ?? [];
}

/** Same word, tolerating an English plural (egg/eggs, tomato/tomatoes). */
function sameWord(a: string, b: string): boolean {
  if (a === b) return true;
  for (const suffix of ['s', 'es']) {
    if (a + suffix === b || b + suffix === a) return true;
  }
  return false;
}

/**
 * Extra pantry words that make a different product: "coconut milk" is not milk and
 * "tomato paste" is not a tomato. A pantry name carrying one of these never fuzzy-matches.
 */
const PRODUCT_CHANGING_WORDS = new Set([
  'coconut', 'almond', 'soy', 'soya', 'oat', 'rice', 'peanut', 'olive', 'sesame', 'sunflower',
  'cocoa', 'paste', 'sauce', 'juice', 'powder', 'stock', 'broth', 'puree', 'syrup', 'extract',
  'кокосово', 'бадемово', 'соево', 'овесено', 'маслиново', 'слънчогледово', 'паста', 'сос', 'сок',
]);

/**
 * Exact name first (plural-tolerant). Otherwise a fuzzy match only when the recipe is the
 * generic side: every recipe word is in the pantry name ("tomato" uses "cherry tomatoes"),
 * and the pantry name adds no product-changing word. The reverse ("olive oil" using a plain
 * "oil") never matches, because a generic pantry item cannot stand in for a specific product.
 * Among fuzzy candidates the one with the fewest extra words wins.
 */
function findPantryMatch(items: PantryItem[], ingredientName: string): PantryItem | undefined {
  const target = normalizeName(ingredientName);
  if (!target) return undefined;

  const exact = items.find((item) => sameWord(normalizeName(item.name), target));
  if (exact) return exact;

  const recipeWords = nameTokens(target);
  if (recipeWords.length === 0) return undefined;

  let best: { item: PantryItem; extra: number } | undefined;
  for (const item of items) {
    const pantryWords = nameTokens(item.name);
    const coversRecipe = recipeWords.every((word) =>
      pantryWords.some((pantryWord) => sameWord(pantryWord, word)),
    );
    if (!coversRecipe) continue;
    const extraWords = pantryWords.filter(
      (pantryWord) => !recipeWords.some((word) => sameWord(pantryWord, word)),
    );
    if (extraWords.some((word) => PRODUCT_CHANGING_WORDS.has(word))) continue;
    if (!best || extraWords.length < best.extra) best = { item, extra: extraWords.length };
  }
  return best?.item;
}

const COUNT_UNITS = new Set(['pcs', 'pc', 'count', 'piece', 'pieces']);

function unitsCompatible(pantryUnit?: string, recipeUnit?: string): boolean {
  const a = pantryUnit?.trim().toLowerCase() ?? '';
  const b = recipeUnit?.trim().toLowerCase() ?? '';
  if (a === b) return true;
  // A missing unit means "pieces". It cannot be compared with grams or millilitres.
  if (!a || !b) return COUNT_UNITS.has(a || b);
  if ((a === 'g' && b === 'kg') || (a === 'kg' && b === 'g')) return true;
  if ((a === 'ml' && b === 'l') || (a === 'l' && b === 'ml')) return true;
  return false;
}

function convertAmount(amount: number, fromUnit: string, toUnit: string): number | null {
  const from = fromUnit.trim().toLowerCase();
  const to = toUnit.trim().toLowerCase();
  if (from === to) return amount;
  if (from === 'kg' && to === 'g') return amount * 1000;
  if (from === 'g' && to === 'kg') return amount / 1000;
  if (from === 'l' && to === 'ml') return amount * 1000;
  if (from === 'ml' && to === 'l') return amount / 1000;
  return null;
}

export function planRecipeDeductions(
  pantryItems: PantryItem[],
  ingredients: RecipeIngredient[],
): DeductionPlan {
  const actions: PlannedDeduction[] = [];
  const skipped: string[] = [];
  const consumedIds = new Set<string>();

  for (const ingredient of ingredients) {
    if (isBaselineStaple(ingredient.name)) continue;

    const match = findPantryMatch(
      pantryItems.filter((item) => !consumedIds.has(item.id)),
      ingredient.name,
    );

    const recipeAmount = Number.isFinite(ingredient.amount) ? ingredient.amount : 0;
    if (recipeAmount <= 0) continue;

    if (!match) {
      skipped.push(ingredient.name);
      continue;
    }

    consumedIds.add(match.id);

    if (match.quantity == null) {
      actions.push({ pantryItemId: match.id, action: 'remove', name: match.name });
      continue;
    }

    if (recipeAmount > 0 && unitsCompatible(match.unit, ingredient.unit)) {
      let subtract = recipeAmount;
      if (match.unit && ingredient.unit && normalizeName(match.unit) !== normalizeName(ingredient.unit)) {
        const converted = convertAmount(recipeAmount, ingredient.unit, match.unit);
        subtract = converted ?? 1;
      }

      const remaining = match.quantity - subtract;
      if (remaining <= 0) {
        actions.push({ pantryItemId: match.id, action: 'remove', name: match.name });
      } else {
        actions.push({
          pantryItemId: match.id,
          action: 'update',
          name: match.name,
          newQuantity: Math.round(remaining * 100) / 100,
        });
      }
      continue;
    }

    const remaining = match.quantity - 1;
    if (remaining <= 0) {
      actions.push({ pantryItemId: match.id, action: 'remove', name: match.name });
    } else {
      actions.push({
        pantryItemId: match.id,
        action: 'update',
        name: match.name,
        newQuantity: Math.round(remaining * 100) / 100,
      });
    }
  }

  return { actions, skipped };
}
