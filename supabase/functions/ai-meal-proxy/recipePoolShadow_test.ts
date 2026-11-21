import { assertAlmostEquals, assertEquals } from 'jsr:@std/assert@1';

import {
  buildAliasIndex,
  buildIngredientCatalog,
  clearIngredientCatalogCache,
} from '../_shared/recipePool/ingredientCatalogDb.ts';
import type { AliasIndex, IngredientCatalog, MapperDeps } from '../_shared/recipePool/ingredientMapper.ts';
import { textAllergenScan } from '../_shared/recipePool/ingredientMapper.ts';
import type { IngredientAliasRow, IngredientRow, IngredientSlug } from '../_shared/recipePool/recipePool.types.ts';
import {
  daysUntilExpiry,
  guardRecipePoolShadow,
  requiredDietTags,
  resolveBlockedAllergens,
  runRecipePoolShadow,
  scheduleRecipePoolShadow,
  strictestMaxMinutes,
  type ShadowFilter,
  type ShadowPage,
  type ShadowRequest,
  type ShadowSupabase,
} from './recipePoolShadow.ts';

const slug = (value: string): IngredientSlug => value as IngredientSlug;
const USER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const RECIPE = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function ingredient(
  partial: Partial<IngredientRow> & Pick<IngredientRow, 'slug' | 'display_name'>,
): IngredientRow {
  return {
    parent_slug: null,
    family_slug: partial.slug,
    depth: 0,
    category: 'other',
    default_role: 'core',
    allergen_groups: [],
    diet_conflicts: [],
    density_g_per_ml: null,
    grams_per_piece: null,
    is_active: true,
    ...partial,
  };
}

function alias(id: number, name: string, ingredientSlug: string): IngredientAliasRow {
  return {
    id,
    alias: name,
    ingredient_slug: slug(ingredientSlug),
    locale: 'en-US',
    confidence: 1,
    source: 'curated',
  };
}

function deps(catalog: IngredientCatalog, aliases: AliasIndex): MapperDeps {
  return { catalog, aliases, locale: 'en-US', textAllergenScan, rng: () => 0 };
}

class Memory {
  inserted: Record<string, unknown>[] = [];
  rpcArgs: Record<string, unknown>[] = [];
  insertError: { message: string } | null = null;
  rpcError: { message: string } | null = null;
  candidates: unknown[] = [];
  lines: Record<string, unknown>[] = [];
  expiries: Record<string, unknown>[] = [];
  ingredients: Record<string, unknown>[] = [];
  aliases: Record<string, unknown>[] = [];

  client(): ShadowSupabase {
    const memory = this;
    return {
      from(table: string) {
        return {
          select(): ShadowFilter {
            return new Chain(memory, table);
          },
          insert(row: Record<string, unknown>) {
            memory.inserted.push(row);
            return Promise.resolve({ error: memory.insertError });
          },
        };
      },
      rpc(_fn: string, args: Record<string, unknown>) {
        memory.rpcArgs.push(args);
        return Promise.resolve({ data: memory.rpcError ? null : memory.candidates, error: memory.rpcError });
      },
    };
  }
}

class Chain implements ShadowFilter {
  private ids: readonly string[] | null = null;

  constructor(
    private readonly memory: Memory,
    private readonly table: string,
  ) {}

  eq(): ShadowFilter {
    return this;
  }

  in(_column: string, values: readonly string[]): ShadowFilter {
    this.ids = values;
    return this;
  }

  order(): ShadowFilter {
    return this;
  }

  range(from: number, to: number): Promise<ShadowPage> {
    let rows = this.rows();
    if (this.ids) {
      const allowed = new Set(this.ids);
      rows = rows.filter((row) => allowed.has(String(row.recipe_id)));
    }
    return Promise.resolve({ data: rows.slice(from, to + 1), error: null });
  }

  private rows(): Record<string, unknown>[] {
    if (this.table === 'ingredients') return this.memory.ingredients;
    if (this.table === 'ingredient_aliases') return this.memory.aliases;
    if (this.table === 'pantry_items') return this.memory.expiries;
    if (this.table === 'recipe_ingredients') return this.memory.lines;
    return [];
  }
}

function request(partial: Partial<ShadowRequest> = {}): ShadowRequest {
  return {
    userId: USER,
    planTier: 'free',
    pantryNames: ['rice'],
    pantryMode: 'mainly_pantry',
    useSoon: false,
    preferences: {},
    keywords: [],
    familyContext: false,
    servedSource: 'ai_generated',
    cacheKey: 'abc123',
    now: new Date('2026-10-24T12:00:00Z'),
    ...partial,
  };
}

function kitchen(): { catalog: IngredientCatalog; aliases: AliasIndex } {
  const rows = [
    ingredient({ slug: slug('chicken'), display_name: 'Chicken' }),
    ingredient({
      slug: slug('chicken_thigh'),
      display_name: 'Chicken thigh',
      parent_slug: slug('chicken'),
      family_slug: slug('chicken'),
      depth: 1,
    }),
    ingredient({ slug: slug('rice'), display_name: 'Rice' }),
    ingredient({ slug: slug('broccoli'), display_name: 'Broccoli' }),
    ingredient({ slug: slug('onion'), display_name: 'Onion' }),
    ingredient({ slug: slug('garlic'), display_name: 'Garlic' }),
    ingredient({ slug: slug('soy_sauce'), display_name: 'Soy sauce' }),
    ingredient({ slug: slug('eggs'), display_name: 'Eggs' }),
    ingredient({ slug: slug('ginger'), display_name: 'Ginger' }),
    ingredient({ slug: slug('sesame_oil'), display_name: 'Sesame oil' }),
    ingredient({ slug: slug('oyster'), display_name: 'Oyster', allergen_groups: ['molluscs'] }),
  ];
  const aliases = [
    alias(1, 'chicken thigh', 'chicken_thigh'),
    alias(2, 'rice', 'rice'),
    alias(3, 'broccoli', 'broccoli'),
    alias(4, 'onion', 'onion'),
    alias(5, 'garlic', 'garlic'),
    alias(6, 'soy sauce', 'soy_sauce'),
    alias(7, 'egg', 'eggs'),
    alias(8, 'oyster', 'oyster'),
  ];
  return { catalog: buildIngredientCatalog(rows), aliases: buildAliasIndex(aliases) };
}

Deno.test('allergen text maps onto dictionary groups or stops the decision', () => {
  const mapped = kitchen();
  const ready = deps(mapped.catalog, mapped.aliases);
  assertEquals(resolveBlockedAllergens(['Tree nuts', 'Wheat'], ready), ['tree_nuts', 'gluten']);
  assertEquals(resolveBlockedAllergens(['oyster'], ready), ['shellfish', 'molluscs']);
  assertEquals(resolveBlockedAllergens(['nightshades'], ready), null);
  assertEquals(resolveBlockedAllergens([], ready), []);
  assertEquals(requiredDietTags(['Vegan', 'gluten-free', 'low carb']), ['vegan', 'gluten_free']);
  assertEquals(strictestMaxMinutes(['45+ min', 'Up to 45 min', 'Up to 15 min']), 15);
  assertEquals(strictestMaxMinutes(['45+ min']), null);
  assertEquals(daysUntilExpiry('2026-10-26', new Date('2026-10-24T23:00:00Z')), 2);
  assertEquals(daysUntilExpiry('2026-10-20', new Date('2026-10-24T00:00:00Z')), 0);
  assertEquals(daysUntilExpiry('2026-02-31', new Date('2026-10-24T00:00:00Z')), null);
});

Deno.test('unmapped allergen text records skipped_unsafe and does not query the pool', async () => {
  const memory = new Memory();
  const mapped = kitchen();
  await runRecipePoolShadow(
    memory.client(),
    request({
      pantryNames: ['rice', 'mystery leaf'],
      preferences: { allergens: ['nightshades'] },
      catalog: mapped,
    }),
  );
  assertEquals(memory.rpcArgs, []);
  assertEquals(memory.inserted.length, 1);
  assertEquals(memory.inserted[0].decision, 'skipped_unsafe');
  assertEquals(memory.inserted[0].candidates, 0);
  assertEquals(memory.inserted[0].best_recipe_id, null);
  assertEquals(memory.inserted[0].mapped_share, 0.5);
  assertEquals(memory.inserted[0].plan_tier, 'free');
  assertEquals(memory.inserted[0].pantry_size, 2);
});

Deno.test('shadow records a pool decision for the worked stir fry', async () => {
  const memory = new Memory();
  memory.expiries = [{ id: '1', name: 'Chicken thigh', estimated_expires_at: '2026-10-26' }];
  memory.candidates = [
    {
      id: RECIPE,
      status: 'verified',
      alpha: 500,
      beta: 1,
      core_family_slugs: ['chicken'],
      all_ingredient_slugs: ['chicken'],
      total_minutes: 30,
    },
  ];
  memory.lines = [
    line(RECIPE, 'chicken', 'core', false),
    line(RECIPE, 'broccoli', 'core', false),
    line(RECIPE, 'rice', 'core', false),
    line(RECIPE, 'garlic', 'aromatic', false),
    line(RECIPE, 'soy_sauce', 'secondary', false),
    line(RECIPE, 'ginger', 'aromatic', false),
    line(RECIPE, 'sesame_oil', 'secondary', false),
  ];
  await runRecipePoolShadow(
    memory.client(),
    request({
      planTier: 'premium',
      pantryMode: 'mainly_pantry',
      pantryNames: ['chicken thigh', 'rice', 'broccoli', 'onion', 'garlic', 'soy sauce', 'eggs'],
      preferences: { meal_preferences: { cooking_time: ['Up to 30 min', '45+ min'] } },
      keywords: ['gluten_free', 'low_carb'],
      servedSource: 'ai_cache',
      catalog: kitchen(),
    }),
  );
  assertEquals(memory.rpcArgs.length, 1);
  assertEquals(memory.rpcArgs[0].p_include_probation, true);
  assertEquals(memory.rpcArgs[0].p_blocked_allergens, []);
  assertEquals(memory.rpcArgs[0].p_required_diets, ['gluten_free']);
  assertEquals(memory.rpcArgs[0].p_max_minutes, 30);
  assertEquals(memory.rpcArgs[0].p_excluded_ids, []);
  assertEquals(memory.rpcArgs[0].p_pantry_families, [
    'broccoli',
    'chicken',
    'eggs',
    'garlic',
    'onion',
    'rice',
    'soy_sauce',
  ]);
  assertEquals(memory.inserted.length, 1);
  const row = memory.inserted[0];
  assertEquals(row.decision, 'pool');
  assertEquals(row.best_recipe_id, RECIPE);
  assertEquals(row.served_source, 'ai_cache');
  assertEquals(row.plan_tier, 'premium');
  assertEquals(row.algorithm_version, 'pool-rank-1');
  assertAlmostEquals(Number(row.best_match), 0.926, 0.001);
});

Deno.test('family context and a known allergen keep probation out of the query', async () => {
  const memory = new Memory();
  await runRecipePoolShadow(
    memory.client(),
    request({
      familyContext: true,
      preferences: { allergens: ['Peanuts'], combined_restrictions: { allergens: ['Eggs'] } },
      catalog: kitchen(),
    }),
  );
  assertEquals(memory.rpcArgs[0].p_include_probation, false);
  assertEquals(memory.rpcArgs[0].p_blocked_allergens, ['peanuts', 'eggs']);
  assertEquals(memory.inserted[0].decision, 'pool_empty');
});

Deno.test('a verified recipe that does not match the pantry is an ai decision', async () => {
  const memory = new Memory();
  memory.candidates = [{ id: RECIPE, status: 'verified', alpha: '2.000', beta: '3.000' }];
  memory.lines = [line(RECIPE, 'ginger', 'core', false)];
  await runRecipePoolShadow(memory.client(), request({ pantryNames: ['rice'], catalog: kitchen() }));
  assertEquals(memory.inserted[0].decision, 'ai');
  assertEquals(memory.inserted[0].best_recipe_id, RECIPE);
  assertEquals(memory.inserted[0].best_score, 0);
});

Deno.test('a shadow failure is logged without the database message', async () => {
  const memory = new Memory();
  memory.insertError = { message: 'do-not-log-basil' };
  const original = console.error;
  const calls: unknown[][] = [];
  console.error = (...args: unknown[]) => {
    calls.push(args);
  };
  try {
    await guardRecipePoolShadow(memory.client(), request({ catalog: kitchen() }));
  } finally {
    console.error = original;
  }
  assertEquals(calls, [['recipe_pool_shadow_failed']]);
});

Deno.test('schedule runs the shadow task after the response is released', async () => {
  const memory = new Memory();
  let task: Promise<unknown> | undefined;
  const globalRuntime = globalThis as {
    EdgeRuntime?: { waitUntil(promise: Promise<unknown>): Promise<unknown> };
  };
  globalRuntime.EdgeRuntime = {
    waitUntil(promise) {
      task = promise;
      return promise;
    },
  };
  try {
    scheduleRecipePoolShadow(memory.client(), request({ catalog: kitchen() }));
    if (!task) throw new Error('shadow task was not scheduled');
    await task;
  } finally {
    delete globalRuntime.EdgeRuntime;
  }
  assertEquals(memory.inserted.length, 1);
  assertEquals(memory.inserted[0].decision, 'pool_empty');
});

Deno.test('the catalog loader can feed a shadow decision', async () => {
  clearIngredientCatalogCache();
  const memory = new Memory();
  memory.ingredients = [
    {
      slug: 'rice',
      display_name: 'Rice',
      parent_slug: null,
      family_slug: 'rice',
      depth: 0,
      category: 'grain',
      default_role: 'core',
      allergen_groups: [],
      diet_conflicts: [],
      density_g_per_ml: null,
      grams_per_piece: null,
      is_active: true,
    },
  ];
  memory.aliases = [
    {
      id: 1,
      alias: 'rice',
      ingredient_slug: 'rice',
      locale: 'en-US',
      confidence: 1,
      source: 'curated',
    },
  ];
  await runRecipePoolShadow(memory.client(), request());
  assertEquals(memory.inserted[0].decision, 'pool_empty');
  assertEquals(memory.inserted[0].mapped_share, 1);
  clearIngredientCatalogCache();
});

function line(recipeId: string, ingredientSlug: string, role: string, optional: boolean): Record<string, unknown> {
  return { recipe_id: recipeId, ingredient_slug: ingredientSlug, role, is_optional: optional };
}
