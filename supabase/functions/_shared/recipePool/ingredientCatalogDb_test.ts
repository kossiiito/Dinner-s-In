import { assertEquals, assertRejects } from 'jsr:@std/assert@1';

import {
  buildAliasIndex,
  loadIngredientCatalog,
  type CatalogFilter,
  type CatalogPage,
  type IngredientCatalogClient,
} from './ingredientCatalogDb.ts';
import type { IngredientAliasRow, IngredientSlug } from './recipePool.types.ts';

function alias(name: string, slug: string): IngredientAliasRow {
  return {
    id: 1,
    alias: name,
    ingredient_slug: slug as IngredientSlug,
    locale: 'en-US',
    confidence: 1,
    source: 'curated',
  };
}

function ingredientRow(slug: string, density: number | string | null = null): Record<string, unknown> {
  return {
    slug,
    display_name: slug,
    parent_slug: null,
    family_slug: slug,
    depth: 0,
    category: 'other',
    default_role: 'secondary',
    allergen_groups: [],
    diet_conflicts: [],
    density_g_per_ml: density,
    grams_per_piece: null,
    is_active: true,
  };
}

function client(options: {
  ingredients: unknown[][];
  aliases: unknown[][];
  ingredientErrors?: Array<{ message: string } | null>;
  calls: { ingredients: number; aliases: number };
}): IngredientCatalogClient {
  return {
    from(table) {
      const pages = table === 'ingredients' ? options.ingredients : options.aliases;
      const query: CatalogFilter = {
        eq: () => query,
        order: () => query,
        range: (start) => {
          const index = Math.floor(start / 1000);
          options.calls[table === 'ingredients' ? 'ingredients' : 'aliases'] += 1;
          const error = table === 'ingredients' ? options.ingredientErrors?.[index] ?? null : null;
          const data = pages[index] ?? [];
          const result: CatalogPage = { data, error };
          return Promise.resolve(result);
        },
      };
      return { select: () => query };
    },
  };
}

Deno.test('pg_trgm similarity is shared trigrams over the union', () => {
  const index = buildAliasIndex([alias('cat', 'paprika')]);
  assertEquals(index.fuzzy('cat', 1)[0]?.similarity, 1);
  const partial = index.fuzzy('ca', 1)[0]?.similarity ?? 0;
  assertEquals(Math.round(partial * 10) / 10, 0.4);
  assertEquals(index.fuzzy('zzzz', 5), []);
});

Deno.test('catalog load pages rows, parses numeric strings, and caches the locale', async () => {
  const calls = { ingredients: 0, aliases: 0 };
  const first = Array.from({ length: 1000 }, (_unused, index) => ingredientRow(`aa${index}`));
  const second = [ingredientRow('water', '1.000')];
  const fake = client({
    ingredients: [first, second],
    aliases: [[{ ...alias('water', 'water'), id: 7, locale: 'en-TEST', confidence: '1.00' }]],
    calls,
  });
  const loaded = await loadIngredientCatalog(fake, 'en-TEST');
  assertEquals(loaded.catalog.get('water' as IngredientSlug)?.density_g_per_ml, 1);
  assertEquals(loaded.aliases.exact('water', 'en-TEST')?.ingredient_slug, 'water');
  assertEquals(calls.ingredients, 2);
  assertEquals(calls.aliases, 1);
  await loadIngredientCatalog(fake, 'en-TEST');
  assertEquals(calls.ingredients, 2);
});

Deno.test('a failed catalog load is not cached', async () => {
  const calls = { ingredients: 0, aliases: 0 };
  let failuresLeft = 1;
  const fake: IngredientCatalogClient = {
    from(table) {
      const query: CatalogFilter = {
        eq: () => query,
        order: () => query,
        range: () => {
          calls[table === 'ingredients' ? 'ingredients' : 'aliases'] += 1;
          if (table === 'ingredients' && failuresLeft > 0) {
            failuresLeft -= 1;
            return Promise.resolve({ data: [], error: { message: 'db down' } });
          }
          const data = table === 'ingredients' ? [ingredientRow('water')] : [];
          return Promise.resolve({ data, error: null });
        },
      };
      return { select: () => query };
    },
  };
  await assertRejects(() => loadIngredientCatalog(fake, 'en-FAIL'), Error, 'db down');
  const loaded = await loadIngredientCatalog(fake, 'en-FAIL');
  assertEquals(loaded.catalog.get('water' as IngredientSlug)?.slug, 'water');
  assertEquals(calls.ingredients, 2);
});
