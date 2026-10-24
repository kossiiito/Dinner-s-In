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

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Whole word, with an optional English plural (s/es) on the needle.
 * Unicode letter/number bounds: `\b` does not treat Cyrillic as a word edge.
 */
function matchesWholeWord(haystack: string, needle: string): boolean {
  if (!needle || !haystack) return false;
  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}])${escapeRegExp(needle)}(?:es|s)?(?![\\p{L}\\p{N}])`,
    'u',
  );
  return pattern.test(haystack);
}

function findPantryMatch(items: PantryItem[], ingredientName: string): PantryItem | undefined {
  const target = normalizeName(ingredientName);
  if (!target) return undefined;

  const exact = items.find((item) => normalizeName(item.name) === target);
  if (exact) return exact;

  return items.find((item) => {
    const pantryName = normalizeName(item.name);
    return matchesWholeWord(pantryName, target) || matchesWholeWord(target, pantryName);
  });
}

function unitsCompatible(pantryUnit?: string, recipeUnit?: string): boolean {
  if (!pantryUnit || !recipeUnit) return true;
  const a = pantryUnit.trim().toLowerCase();
  const b = recipeUnit.trim().toLowerCase();
  if (a === b) return true;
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
        newQuantity: remaining,
      });
    }
  }

  return { actions, skipped };
}
