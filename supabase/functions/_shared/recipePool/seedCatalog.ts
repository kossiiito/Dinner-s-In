import { buildAliasIndex, buildIngredientCatalog } from './ingredientCatalogDb.ts';
import { textAllergenScan, type MapperDeps } from './ingredientMapper.ts';
import { INGREDIENT_SEED, type SeedIngredient } from './ingredientSeed.ts';
import type { IngredientAliasRow, IngredientRow, IngredientSlug } from './recipePool.types.ts';

const slug = (value: string): IngredientSlug => value as IngredientSlug;

function rootOf(entry: SeedIngredient, bySlug: Map<string, SeedIngredient>): SeedIngredient {
  let current = entry;
  const seen = new Set<string>();
  while (current.parentSlug) {
    if (seen.has(current.slug)) throw new Error(`cycle at ${current.slug}`);
    seen.add(current.slug);
    const parent = bySlug.get(current.parentSlug);
    if (!parent) throw new Error(`missing parent ${current.parentSlug}`);
    current = parent;
  }
  return current;
}

function depthOf(entry: SeedIngredient, bySlug: Map<string, SeedIngredient>): number {
  let depth = 0;
  let current = entry;
  const seen = new Set<string>();
  while (current.parentSlug) {
    if (seen.has(current.slug)) throw new Error(`cycle at ${current.slug}`);
    seen.add(current.slug);
    const parent = bySlug.get(current.parentSlug);
    if (!parent) throw new Error(`missing parent ${current.parentSlug}`);
    current = parent;
    depth += 1;
  }
  return depth;
}

/** In-memory copy of the ingredient seed. Dry-run does not need a database. */
export function seedMapperDeps(): MapperDeps {
  const bySlug = new Map(INGREDIENT_SEED.map((entry) => [entry.slug, entry]));
  const rows: IngredientRow[] = INGREDIENT_SEED.map((entry) => {
    const root = rootOf(entry, bySlug);
    return {
      slug: slug(entry.slug),
      display_name: entry.displayName,
      parent_slug: entry.parentSlug == null ? null : slug(entry.parentSlug),
      family_slug: slug(root.slug),
      depth: depthOf(entry, bySlug),
      category: entry.category,
      default_role: entry.defaultRole,
      allergen_groups: [...entry.allergenGroups],
      diet_conflicts: [...entry.dietConflicts],
      density_g_per_ml: entry.densityGPerMl,
      grams_per_piece: entry.gramsPerPiece,
      is_active: true,
    };
  });
  let aliasId = 1;
  const aliasRows: IngredientAliasRow[] = INGREDIENT_SEED.flatMap((entry) =>
    entry.aliases.map((alias) => {
      aliasId += 1;
      return {
        id: aliasId,
        alias,
        ingredient_slug: slug(entry.slug),
        locale: 'en-US',
        confidence: 1,
        source: 'seed_import' as const,
      };
    }),
  );
  return {
    catalog: buildIngredientCatalog(rows),
    aliases: buildAliasIndex(aliasRows),
    locale: 'en-US',
    textAllergenScan,
    rng: () => 0,
  };
}
