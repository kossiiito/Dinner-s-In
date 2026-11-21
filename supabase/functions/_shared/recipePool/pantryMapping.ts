import { parseIngredientLine, resolveIngredient, type MapperDeps } from './ingredientMapper.ts';
import type { IngredientSlug } from './recipePool.types.ts';

export interface PantryMapping {
  slug: IngredientSlug;
  familySlug: IngredientSlug;
}

export function mapPantryNames(names: readonly string[], deps: MapperDeps): Array<PantryMapping | null> {
  const pantryDeps: MapperDeps = {
    ...deps,
    aliases: {
      exact: (key, locale) => deps.aliases.exact(key, locale),
      fuzzy: () => [],
    },
  };
  return names.map((name) => mapOne(name, pantryDeps));
}

function mapOne(name: string, deps: MapperDeps): PantryMapping | null {
  if (name.trim() === '') return null;
  const resolved = resolveIngredient(parseIngredientLine({ kind: 'raw', text: name }), deps);
  if (resolved.slug == null) return null;
  if (resolved.method !== 'exact' && resolved.method !== 'alias' && resolved.method !== 'hierarchy') return null;
  const row = deps.catalog.get(resolved.slug);
  if (!row) return null;
  return { slug: resolved.slug, familySlug: row.family_slug };
}
