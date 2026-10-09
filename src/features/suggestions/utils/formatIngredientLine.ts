import type { RecipeIngredient } from '@/features/suggestions/hooks/useSuggestionsQuery';

/** Discrete items stay unit "count" in data. The line shows the number and the name only. */
function visibleUnit(unit: string): string {
  const trimmed = unit.trim();
  return trimmed.toLowerCase() === 'count' ? '' : trimmed;
}

/** Renders one ingredient. Amount 0 is a to-taste seasoning and must not show a zero. */
export function formatIngredientLine(ingredient: RecipeIngredient): string {
  const name = ingredient.name.trim();
  const notes = ingredient.notes?.trim();
  const base =
    ingredient.amount === 0
      ? `To taste ${name}`
      : [String(ingredient.amount), visibleUnit(ingredient.unit), name].filter(Boolean).join(' ');
  return notes ? `${base} (${notes})` : base;
}
