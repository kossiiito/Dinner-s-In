/**
 * Owned spices are resolved from catalog ids only. This file has no imports so
 * Jest can load it. Labels supplied by the client are ignored by labelsForSpiceIds.
 */

export type SpiceCatalogEntry = {
  id: string;
  label: string;
  allergens: readonly string[];
};

export const SPICE_CATALOG: readonly SpiceCatalogEntry[] = [
  { id: 'paprika', label: 'Paprika', allergens: [] },
  { id: 'garlic_powder', label: 'Garlic powder', allergens: [] },
  { id: 'onion_powder', label: 'Onion powder', allergens: [] },
  { id: 'cumin', label: 'Cumin', allergens: [] },
  { id: 'chili_flakes', label: 'Chili flakes', allergens: [] },
  { id: 'cinnamon', label: 'Cinnamon', allergens: [] },
  { id: 'chili_powder', label: 'Chili powder', allergens: [] },
  { id: 'cayenne', label: 'Cayenne', allergens: [] },
  { id: 'turmeric', label: 'Turmeric', allergens: [] },
  { id: 'nutmeg', label: 'Nutmeg', allergens: [] },
  { id: 'ground_ginger', label: 'Ground ginger', allergens: [] },
  { id: 'coriander', label: 'Coriander', allergens: [] },
  { id: 'oregano', label: 'Oregano', allergens: [] },
  { id: 'italian_seasoning', label: 'Italian seasoning', allergens: [] },
  { id: 'basil', label: 'Basil', allergens: [] },
  { id: 'thyme', label: 'Thyme', allergens: [] },
  { id: 'rosemary', label: 'Rosemary', allergens: [] },
  { id: 'parsley', label: 'Parsley', allergens: [] },
  { id: 'bay_leaf', label: 'Bay leaf', allergens: [] },
  { id: 'dill', label: 'Dill', allergens: [] },
  { id: 'soy_sauce', label: 'Soy sauce', allergens: ['soy', 'gluten'] },
  { id: 'vinegar', label: 'Vinegar', allergens: [] },
  { id: 'mustard', label: 'Mustard', allergens: [] },
  { id: 'ketchup', label: 'Ketchup', allergens: [] },
  { id: 'hot_sauce', label: 'Hot sauce', allergens: [] },
  { id: 'worcestershire', label: 'Worcestershire sauce', allergens: ['fish'] },
  { id: 'mayonnaise', label: 'Mayonnaise', allergens: ['eggs'] },
  { id: 'fish_sauce', label: 'Fish sauce', allergens: ['fish'] },
  { id: 'sesame_oil', label: 'Sesame oil', allergens: ['sesame'] },
  { id: 'sugar', label: 'Sugar', allergens: [] },
  { id: 'brown_sugar', label: 'Brown sugar', allergens: [] },
  { id: 'honey', label: 'Honey', allergens: [] },
  { id: 'maple_syrup', label: 'Maple syrup', allergens: [] },
];

const BY_ID = new Map(SPICE_CATALOG.map((item) => [item.id, item]));

/**
 * Catalog labels for known ids, minus spices whose allergen groups are blocked.
 * `ignoredLabels` is accepted so body labels cannot add a spice that has no id.
 */
export function labelsForSpiceIds(
  ids: readonly string[],
  blockedGroups: ReadonlySet<string>,
  ignoredLabels: readonly string[] = [],
): string[] {
  void ignoredLabels;
  const seen = new Set<string>();
  const labels: string[] = [];
  for (const id of ids) {
    const key = id.trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const item = BY_ID.get(key);
    if (!item) continue;
    if (item.allergens.some((group) => blockedGroups.has(group))) continue;
    labels.push(item.label);
  }
  return labels;
}
