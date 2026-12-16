import { assertEquals, assertMatch, assertRejects } from 'jsr:@std/assert@1';

import { buildAliasIndex, buildIngredientCatalog } from '../_shared/recipePool/ingredientCatalogDb.ts';
import type { AliasIndex, IngredientCatalog } from '../_shared/recipePool/ingredientMapper.ts';
import type { ModerationVerdict } from '../_shared/recipePool/poolQa.ts';
import type { IngredientAliasRow, IngredientRow, IngredientSlug } from '../_shared/recipePool/recipePool.types.ts';
import {
  guardRecipePoolIngest,
  parseDailyCap,
  privacyReasons,
  runRecipePoolIngest,
  scheduleRecipePoolIngest,
  type IngestDeps,
  type IngestFilter,
  type IngestPage,
  type IngestRequest,
  type IngestSupabase,
  type IngestUpdate,
} from './recipePoolIngest.ts';

const slug = (value: string): IngredientSlug => value as IngredientSlug;
const USER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const POOL_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

function ingredient(value: string, role: IngredientRow['default_role'], allergens: IngredientRow['allergen_groups'] = []): IngredientRow {
  return {
    slug: slug(value),
    display_name: value[0].toUpperCase() + value.slice(1),
    parent_slug: null,
    family_slug: slug(value),
    depth: 0,
    category: 'other',
    default_role: role,
    allergen_groups: allergens,
    diet_conflicts: [],
    density_g_per_ml: null,
    grams_per_piece: role === 'core' ? 120 : null,
    is_active: true,
  };
}

function alias(id: number, name: string, target: string): IngredientAliasRow {
  return { id, alias: name, ingredient_slug: slug(target), locale: 'en-US', confidence: 1, source: 'curated' };
}

function kitchen(): { catalog: IngredientCatalog; aliases: AliasIndex } {
  return {
    catalog: buildIngredientCatalog([
      ingredient('spaghetti', 'core', ['gluten']),
      ingredient('tomato', 'core'),
      ingredient('salt', 'staple'),
    ]),
    aliases: buildAliasIndex([alias(1, 'spaghetti', 'spaghetti'), alias(2, 'tomato', 'tomato'), alias(3, 'salt', 'salt')]),
  };
}

class Memory {
  rpcCalls: Array<{ fn: string; args: Record<string, unknown> }> = [];
  rpcResult: { data: unknown; error: { message: string } | null } = { data: POOL_ID, error: null };
  prior: Record<string, unknown>[] = [];
  priorError: { message: string } | null = null;
  priorFilters: Array<[string, unknown]> = [];
  updates: Array<{ table: string; values: Record<string, unknown>; filters: Array<[string, unknown]> }> = [];
  updateError: { message: string } | null = null;

  client(): IngestSupabase {
    const memory = this;
    return {
      from(table: string) {
        return {
          select(): IngestFilter {
            return new Chain(memory, table);
          },
          update(values: Record<string, unknown>) {
            const update = { table, values, filters: [] as Array<[string, unknown]> };
            memory.updates.push(update);
            const chain: IngestUpdate = {
              eq(column, value) {
                update.filters.push([column, value]);
                return chain;
              },
              then: (onfulfilled, onrejected) =>
                Promise.resolve({ data: null, error: memory.updateError }).then(onfulfilled, onrejected),
            };
            return chain;
          },
        };
      },
      rpc(fn: string, args: Record<string, unknown>) {
        memory.rpcCalls.push({ fn, args });
        return Promise.resolve(memory.rpcResult);
      },
    };
  }
}

class Chain implements IngestFilter {
  constructor(
    private readonly memory: Memory,
    private readonly table: string,
  ) {}

  eq(column: string, value: string | boolean): IngestFilter {
    this.memory.priorFilters.push([column, value]);
    return this;
  }

  in(column: string, values: readonly string[]): IngestFilter {
    this.memory.priorFilters.push([column, values]);
    return this;
  }

  overlaps(column: string, values: readonly string[]): IngestFilter {
    this.memory.priorFilters.push([column, values]);
    return this;
  }

  order(): IngestFilter {
    return this;
  }

  range(from: number, to: number): Promise<IngestPage> {
    if (this.table !== 'recipe_pool') return Promise.resolve({ data: [], error: null });
    if (this.memory.priorError) return Promise.resolve({ data: null, error: this.memory.priorError });
    return Promise.resolve({ data: this.memory.prior.slice(from, to + 1), error: null });
  }
}

function request(partial: Partial<IngestRequest> = {}): IngestRequest {
  return {
    poolRecipeId: POOL_ID,
    userId: USER,
    cacheKey: 'cache-key-1',
    model: 'test-model',
    promptVersion: 'v8',
    dailyCap: 100,
    customText: false,
    childProfile: false,
    familyShare: false,
    catalog: kitchen(),
    recipe: {
      title: 'Tomato spaghetti',
      minutes: 25,
      servings: 2,
      ingredients: [
        { name: 'spaghetti', amount: 200, unit: 'g' },
        { name: 'tomato', amount: 2, unit: '' },
        { name: 'salt', amount: 0, unit: '' },
      ],
      steps: ['Boil the spaghetti.', 'Toss the spaghetti with tomato and salt.'],
      nutrition_per_100g: { calories: 150, protein_g: 5, carbs_g: 28, fat_g: 2 },
    },
    ...partial,
  };
}

function deps(verdict: ModerationVerdict = 'clean', seen: string[] = []): IngestDeps {
  return {
    moderate(text: string) {
      seen.push(text);
      return Promise.resolve(verdict);
    },
  };
}

Deno.test('the daily cap env must be a positive integer', () => {
  assertEquals(parseDailyCap('10'), 10);
  assertEquals(parseDailyCap(' 7 '), 7);
  assertEquals(parseDailyCap(undefined), null);
  assertEquals(parseDailyCap(''), null);
  assertEquals(parseDailyCap('0'), null);
  assertEquals(parseDailyCap('-1'), null);
  assertEquals(parseDailyCap('1.5'), null);
  assertEquals(parseDailyCap('abc'), null);
  assertEquals(parseDailyCap('1e3'), null);
});

Deno.test('privacy reasons follow the table order', () => {
  assertEquals(privacyReasons({ customText: false, childProfile: false, familyShare: false }, true), []);
  assertEquals(
    privacyReasons({ customText: true, childProfile: true, familyShare: true }, false),
    ['custom_text', 'child_profile', 'family_share', 'low_confidence_mapping'],
  );
  assertEquals(privacyReasons({ customText: false, childProfile: false, familyShare: true }, true), ['family_share']);
});

Deno.test('a clean generation becomes a public draft with a passing QA list', async () => {
  const memory = new Memory();
  const seen: string[] = [];
  await runRecipePoolIngest(memory.client(), request(), deps('clean', seen));
  assertEquals(memory.rpcCalls.length, 1);
  const { fn, args } = memory.rpcCalls[0];
  assertEquals(fn, 'create_ai_pool_draft');
  assertEquals(args.p_id, POOL_ID);
  assertEquals(args.p_creator, USER);
  assertEquals(args.p_global_cap, 100);
  assertEquals(args.p_privacy_reasons, []);
  assertEquals(args.p_qa_reasons, []);
  assertEquals(args.p_extra_allergens, []);
  const recipe = args.p_recipe as Record<string, unknown>;
  assertEquals(recipe.title, 'Tomato spaghetti');
  assertEquals(recipe.steps, ['Boil the spaghetti.', 'Toss the spaghetti with tomato and salt.']);
  assertEquals(recipe.servings, 2);
  assertEquals(recipe.total_minutes, 25);
  assertEquals(recipe.generation_key, 'cache-key-1');
  assertEquals(recipe.model, 'test-model');
  assertEquals(recipe.prompt_version, 'v8');
  assertEquals(recipe.nutrition_per_100g, { calories: 150, protein_g: 5, carbs_g: 28, fat_g: 2 });
  assertMatch(String(recipe.content_hash), /^[0-9a-f]{64}$/);
  const lines = args.p_lines as Array<Record<string, unknown>>;
  assertEquals(lines.map((line) => line.ingredient_slug), ['spaghetti', 'tomato', 'salt']);
  assertEquals(lines[2].is_to_taste, true);
  assertEquals(seen.length, 1);
  assertEquals(seen[0].includes('Tomato spaghetti') && seen[0].includes('Boil the spaghetti.'), true);
  assertEquals(memory.priorFilters, [
    ['status', ['probation', 'verified']],
    ['core_slugs', ['spaghetti', 'tomato']],
  ]);
});

Deno.test('request context makes the row private', async () => {
  const memory = new Memory();
  await runRecipePoolIngest(memory.client(), request({ customText: true, familyShare: true }), deps());
  assertEquals(memory.rpcCalls[0].args.p_privacy_reasons, ['custom_text', 'family_share']);
});

Deno.test('an unmapped line is private and fails QA', async () => {
  const memory = new Memory();
  const base = request();
  const recipe = {
    ...base.recipe,
    ingredients: [...base.recipe.ingredients, { name: 'zorblax', amount: 1, unit: 'tbsp' }],
    steps: ['Boil the spaghetti.', 'Toss the spaghetti with tomato, zorblax and salt.'],
  };
  await runRecipePoolIngest(memory.client(), { ...base, recipe }, deps());
  assertEquals(memory.rpcCalls[0].args.p_privacy_reasons, ['low_confidence_mapping']);
  assertEquals(memory.rpcCalls[0].args.p_qa_reasons, ['mapping_blocker']);
});

Deno.test('moderation outages and near duplicates are QA reasons', async () => {
  const memory = new Memory();
  memory.prior = [{ title: 'Quick tomato spaghetti', all_ingredient_slugs: ['salt', 'spaghetti', 'tomato'] }];
  await runRecipePoolIngest(memory.client(), request(), deps('unavailable'));
  assertEquals(memory.rpcCalls[0].args.p_qa_reasons, ['near_duplicate', 'moderation_unavailable']);
});

Deno.test('out-of-range minutes are dropped and bad servings stop the ingest', async () => {
  const memory = new Memory();
  const base = request();
  await runRecipePoolIngest(memory.client(), { ...base, recipe: { ...base.recipe, minutes: 0 } }, deps());
  assertEquals((memory.rpcCalls[0].args.p_recipe as Record<string, unknown>).total_minutes, null);
  const stopped = new Memory();
  await assertRejects(() =>
    runRecipePoolIngest(stopped.client(), { ...base, recipe: { ...base.recipe, servings: 0 } }, deps()),
  );
  assertEquals(stopped.rpcCalls.length, 0);
});

Deno.test('bad ids, an empty cache key or a bad cap stop before any write', async () => {
  for (const partial of [{ userId: 'nope' }, { poolRecipeId: 'nope' }, { cacheKey: '' }, { dailyCap: 0 }]) {
    const memory = new Memory();
    await assertRejects(() => runRecipePoolIngest(memory.client(), request(partial), deps()));
    assertEquals(memory.rpcCalls.length, 0);
  }
});

Deno.test('a prior read error stops the ingest', async () => {
  const memory = new Memory();
  memory.priorError = { message: 'boom' };
  await assertRejects(() => runRecipePoolIngest(memory.client(), request(), deps()));
  assertEquals(memory.rpcCalls.length, 0);
});

Deno.test('an ingest failure is logged without the database message', async () => {
  const memory = new Memory();
  memory.rpcResult = { data: null, error: { message: 'do-not-log-basil' } };
  const original = console.error;
  const calls: unknown[][] = [];
  console.error = (...args: unknown[]) => {
    calls.push(args);
  };
  try {
    await guardRecipePoolIngest(memory.client(), request(), deps());
  } finally {
    console.error = original;
  }
  assertEquals(calls, [['recipe_pool_ingest_failed']]);
});

Deno.test('schedule runs the ingest after the response is released', async () => {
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
    scheduleRecipePoolIngest(memory.client(), request(), deps());
    assertEquals(memory.rpcCalls.length, 0);
    if (!task) throw new Error('ingest task was not scheduled');
    await task;
  } finally {
    delete globalRuntime.EdgeRuntime;
  }
  assertEquals(memory.rpcCalls.length, 1);
});

Deno.test('schedule throws when the edge runtime is missing', () => {
  let threw = false;
  try {
    scheduleRecipePoolIngest(new Memory().client(), request(), deps());
  } catch {
    threw = true;
  }
  assertEquals(threw, true);
});

Deno.test('a new draft is tagged with the meal type it was generated for', async () => {
  const memory = new Memory();
  await runRecipePoolIngest(memory.client(), request({ mealType: 'breakfast' }), deps());
  assertEquals(memory.updates, [{
    table: 'recipe_pool',
    values: { meal_types: ['breakfast'] },
    filters: [['id', POOL_ID], ['status', 'draft']],
  }]);
});

Deno.test('no meal type, or a capped draft, tags nothing', async () => {
  const untyped = new Memory();
  await runRecipePoolIngest(untyped.client(), request(), deps());
  assertEquals(untyped.updates, []);

  const capped = new Memory();
  capped.rpcResult = { data: null, error: null };
  await runRecipePoolIngest(capped.client(), request({ mealType: 'dinner' }), deps());
  assertEquals(capped.updates, []);
});

Deno.test('a failed meal type tag fails the ingest', async () => {
  const memory = new Memory();
  memory.updateError = { message: 'boom' };
  await assertRejects(() => runRecipePoolIngest(memory.client(), request({ mealType: 'lunch' }), deps()));
});
