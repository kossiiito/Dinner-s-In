import { assertEquals } from 'jsr:@std/assert@1';

import { normalizeKey } from './ingredientMapper.ts';
import { INGREDIENT_SEED } from './ingredientSeed.ts';
import { ALLERGEN_GROUPS, DIET_TAGS, type AllergenGroup, type DietTag } from './recipePool.types.ts';

function byAlias(alias: string) {
  const key = normalizeKey(alias);
  return INGREDIENT_SEED.find((entry) => entry.aliases.includes(key));
}

function ordered<T extends string>(values: readonly T[], order: readonly T[]): T[] {
  const rank = new Map(order.map((value, index) => [value, index]));
  return [...values].sort((left, right) => (rank.get(left) ?? 99) - (rank.get(right) ?? 99));
}

Deno.test('seed size stays in the common US range', () => {
  assertEquals(INGREDIENT_SEED.length >= 300 && INGREDIENT_SEED.length <= 400, true);
});

Deno.test('every alias is the normalizeKey form and aliases are unique', () => {
  const seen = new Map<string, string>();
  for (const entry of INGREDIENT_SEED) {
    assertEquals(entry.aliases.includes(normalizeKey(entry.displayName)), true);
    for (const alias of entry.aliases) {
      assertEquals(alias, normalizeKey(alias));
      const owner = seen.get(alias);
      if (owner) throw new Error(`alias "${alias}" is on ${owner} and ${entry.slug}`);
      seen.set(alias, entry.slug);
    }
  }
});

Deno.test('every parent exists, is a root, and is listed before its child', () => {
  const index = new Map(INGREDIENT_SEED.map((entry, position) => [entry.slug, position]));
  for (const entry of INGREDIENT_SEED) {
    if (!entry.parentSlug) continue;
    const parentAt = index.get(entry.parentSlug);
    if (parentAt == null) throw new Error(`missing parent ${entry.parentSlug}`);
    assertEquals(parentAt < index.get(entry.slug)!, true);
    assertEquals(INGREDIENT_SEED[parentAt].parentSlug, null);
    const seen = new Set<string>();
    let cursor: string | null = entry.slug;
    while (cursor) {
      if (seen.has(cursor)) throw new Error(`cycle at ${entry.slug}`);
      seen.add(cursor);
      cursor = INGREDIENT_SEED[index.get(cursor)!].parentSlug;
    }
  }
});

const COMPOUND: ReadonlyArray<{
  alias: string;
  allergens: readonly AllergenGroup[];
  diets: readonly DietTag[];
}> = [
  { alias: 'worcestershire sauce', allergens: ['fish'], diets: ['vegetarian', 'vegan'] },
  { alias: 'pesto', allergens: ['tree_nuts', 'dairy'], diets: ['vegan'] },
  { alias: 'soy sauce', allergens: ['gluten', 'soy'], diets: [] },
  { alias: 'fish sauce', allergens: ['fish'], diets: ['vegetarian', 'vegan'] },
  { alias: 'oyster sauce', allergens: ['shellfish', 'molluscs'], diets: ['vegetarian', 'vegan'] },
  { alias: 'mayonnaise', allergens: ['eggs'], diets: ['vegan'] },
  { alias: 'tahini', allergens: ['sesame'], diets: [] },
  { alias: 'miso', allergens: ['soy'], diets: [] },
  { alias: 'hoisin sauce', allergens: ['gluten', 'soy'], diets: [] },
  { alias: 'cream of mushroom soup', allergens: ['gluten', 'dairy'], diets: ['vegan'] },
  { alias: 'breadcrumb', allergens: ['gluten'], diets: [] },
  { alias: 'pasta', allergens: ['gluten'], diets: [] },
  { alias: 'butter', allergens: ['dairy'], diets: ['vegan'] },
  { alias: 'ghee', allergens: ['dairy'], diets: ['vegan'] },
  { alias: 'anchovy', allergens: ['fish'], diets: ['vegetarian', 'vegan'] },
  { alias: 'caesar dressing', allergens: ['dairy', 'eggs', 'fish'], diets: ['vegetarian', 'vegan'] },
  { alias: 'wine', allergens: ['sulfites'], diets: [] },
  { alias: 'mustard', allergens: ['mustard'], diets: [] },
  { alias: 'celery', allergens: ['celery'], diets: [] },
  { alias: 'sugar', allergens: [], diets: ['keto'] },
  { alias: 'honey', allergens: [], diets: ['vegan'] },
  { alias: 'chicken', allergens: [], diets: ['vegetarian', 'vegan', 'pescatarian'] },
  { alias: 'salmon', allergens: ['fish'], diets: ['vegetarian', 'vegan'] },
  { alias: 'shrimp', allergens: ['shellfish'], diets: ['vegetarian', 'vegan'] },
  { alias: 'milk', allergens: ['dairy'], diets: ['vegan'] },
  { alias: 'egg', allergens: ['eggs'], diets: ['vegan'] },
];

Deno.test('compound foods have exactly the dictionary allergens and diet conflicts', () => {
  for (const expected of COMPOUND) {
    const entry = byAlias(expected.alias);
    if (!entry) throw new Error(`missing ${expected.alias}`);
    assertEquals(entry.allergenGroups, ordered(expected.allergens, ALLERGEN_GROUPS));
    assertEquals(entry.dietConflicts, ordered(expected.diets, DIET_TAGS));
  }
});

Deno.test('coriander herb and seed stay on different ingredients', () => {
  assertEquals(normalizeKey('coriander leaves'), 'coriander leave');
  assertEquals(byAlias('cilantro')?.slug, 'cilantro');
  assertEquals(byAlias('fresh coriander')?.slug, 'cilantro');
  assertEquals(byAlias('coriander leaf')?.slug, 'cilantro');
  assertEquals(byAlias('coriander leaves')?.slug, 'cilantro');
  assertEquals(byAlias('coriander')?.slug, 'coriander');
  assertEquals(byAlias('ground coriander')?.slug, 'coriander');
  assertEquals(byAlias('coriander seed')?.slug, 'coriander');
  assertEquals(byAlias('coriander seeds')?.slug, 'coriander');
  assertEquals(byAlias('cilantro')?.defaultRole, 'aromatic');
  assertEquals(byAlias('coriander')?.defaultRole, 'spice');
});
