import { assertEquals } from 'jsr:@std/assert@1';

import { clearIngredientCatalogCache } from '../_shared/recipePool/ingredientCatalogDb.ts';
import type { RecipePoolId } from '../_shared/recipePool/recipePool.types.ts';
import type { ScoredCandidate } from '../_shared/recipePool/poolRanking.ts';
import {
  isUserInPoolRollout,
  orderPoolCandidates,
  poolCacheKey,
  poolContextHash,
  readMealSource,
  rolloutBucket,
  rolloutPercent,
  servePoolRecipe,
} from './recipePoolServe.ts';

const USER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const SESSION = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const RECIPES_ROW = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const RECIPE = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const OTHER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
const SERVED = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const SKIPPED = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
const QUOTA = {
  planTier: 'free' as const,
  dayStart: '2026-10-23T21:00:00.000Z',
  monthStart: '2026-09-30T21:00:00.000Z',
  dailyLimit: 5,
  monthlyLimit: 60,
  familyMonthlyLimit: null,
};
const IMAGE = 'pool/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/cccccccc-cccc-4ccc-8ccc-cccccccccccc.jpg';

const INGREDIENTS = [{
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
}];

const ALIASES = [{
  id: 1,
  alias: 'rice',
  ingredient_slug: 'rice',
  locale: 'en-US',
  confidence: 1,
  source: 'curated',
}];

type Row = Record<string, unknown>;

class Store {
  serves: Row[] = [];
  sessions: Row[] = [];
  pool: Row[] = [];
  lines: Row[] = [];
  pantry: Row[] = [];
  interactions: Row[] = [];
  recipes: Row[] = [];
  match: Row[] = [];
  recordMessage: string | null = null;
  recordDetails: string | null = null;
  replay: Row | null = null;
  rpcs: Array<{ fn: string; args: Record<string, unknown> }> = [];
  reads = 0;

  client(): object {
    const store = this;
    return {
      from(table: string) {
        store.reads += 1;
        return new Query(store, table);
      },
      rpc(fn: string, args: Record<string, unknown>) {
        store.rpcs.push({ fn, args });
        if (fn === 'match_pool_candidates') return Promise.resolve({ data: store.match, error: null });
        if (fn === 'record_pool_serve') {
          if (store.recordMessage) {
            const error = { message: store.recordMessage, details: store.recordDetails };
            return Promise.resolve({ data: null, error });
          }
          if (store.replay) return Promise.resolve({ data: [{ ...store.replay, replayed: true }], error: null });
          const existing = store.serves.find((row) =>
            row.user_id === args.p_user_id && row.idempotency_key === args.p_idempotency_key
          );
          if (existing) return Promise.resolve({ data: [{ ...existing, replayed: true }], error: null });
          const row = {
            user_id: args.p_user_id,
            idempotency_key: args.p_idempotency_key,
            recipe_id: args.p_recipe_id,
            session_id: args.p_session_id,
            recipes_row_id: args.p_recipes_row_id,
            was_exploration: args.p_was_exploration,
            replayed: false,
          };
          store.serves.push(row);
          return Promise.resolve({ data: [row], error: null });
        }
        return Promise.resolve({ data: null, error: { message: 'unknown_rpc' } });
      },
      storage: {
        from() {
          return {
            getPublicUrl(path: string) {
              return { data: { publicUrl: `https://cdn.test/${path}` } };
            },
          };
        },
      },
    };
  }

  rows(table: string): Row[] {
    if (table === 'ingredients') return INGREDIENTS;
    if (table === 'ingredient_aliases') return ALIASES;
    if (table === 'recommendation_serves') return this.serves;
    if (table === 'recommendation_sessions') return this.sessions;
    if (table === 'recipe_pool') return this.pool;
    if (table === 'recipe_ingredients') return this.lines;
    if (table === 'pantry_items') return this.pantry;
    if (table === 'user_recipe_interactions') return this.interactions;
    if (table === 'recipes') return this.recipes;
    return [];
  }
}

class Query {
  constructor(
    private readonly store: Store,
    private readonly table: string,
  ) {}

  select(): Chain {
    return new Chain(() => this.store.rows(this.table));
  }

  insert(row: Row) {
    const session = {
      id: SESSION,
      served_recipe_ids: [],
      served_count: 0,
      exploration_count: 0,
      expires_at: '2099-01-01T00:00:00.000Z',
      ...row,
    };
    this.store.sessions.push(session);
    return {
      select() {
        return {
          single: () => Promise.resolve({ data: session, error: null }),
        };
      },
    };
  }

  upsert(row: Row, options: { ignoreDuplicates?: boolean }) {
    const existing = this.store.recipes.find((item) => item.cache_key === row.cache_key);
    if (!existing) this.store.recipes.push({ id: RECIPES_ROW, ...row });
    else if (options.ignoreDuplicates !== true) Object.assign(existing, row);
    return Promise.resolve({ data: null, error: null });
  }
}

class Chain {
  private readonly filters: Array<(row: Row) => boolean> = [];
  private max: number | null = null;

  constructor(private readonly rows: () => Row[]) {}

  eq(column: string, value: string | boolean): this {
    this.filters.push((row) => row[column] === value);
    return this;
  }

  in(column: string, values: readonly string[]): this {
    const allowed = new Set(values);
    this.filters.push((row) => allowed.has(String(row[column])));
    return this;
  }

  gt(column: string, value: string): this {
    this.filters.push((row) => String(row[column]) > value);
    return this;
  }

  gte(column: string, value: string): this {
    this.filters.push((row) => String(row[column]) >= value);
    return this;
  }

  order(): this {
    return this;
  }

  limit(count: number): this {
    this.max = count;
    return this;
  }

  maybeSingle(): Promise<{ data: unknown; error: { message: string } | null }> {
    const rows = this.apply();
    if (rows.length > 1) return Promise.resolve({ data: null, error: { message: 'multiple' } });
    return Promise.resolve({ data: rows[0] ?? null, error: null });
  }

  range(from: number, to: number): Promise<{ data: unknown; error: null }> {
    return Promise.resolve({ data: this.apply().slice(from, to + 1), error: null });
  }

  then<T>(onfulfilled: (value: { data: unknown; error: null }) => T): Promise<T> {
    return Promise.resolve({ data: this.apply(), error: null }).then(onfulfilled);
  }

  private apply(): Row[] {
    const rows = this.rows().filter((row) => this.filters.every((filter) => filter(row)));
    return this.max == null ? rows : rows.slice(0, this.max);
  }
}

function recipe(id: string, title: string, status: 'probation' | 'verified' = 'verified', isPrivate = false): Row {
  return {
    id,
    status,
    is_private: isPrivate,
    title,
    servings: 2,
    total_minutes: 20,
    steps: ['Cook the rice.'],
    nutrition_per_100g: null,
    image_path: id === RECIPE ? IMAGE : null,
    core_family_slugs: ['rice'],
    allergen_groups: [],
  };
}

function line(recipeId: string): Row {
  return {
    recipe_id: recipeId,
    position: 1,
    display_name: 'Rice',
    ingredient_slug: 'rice',
    role: 'core',
    amount: 236.588,
    unit: 'ml',
    is_to_taste: false,
    is_optional: false,
    preparation: null,
    us_display_hint: null,
  };
}

function request(partial: Record<string, unknown> = {}) {
  return {
    userId: USER,
    idempotencyKey: 'serve-key',
    requestedSessionId: null,
    poolEnabled: true,
    pantryNames: ['rice'],
    pantryMode: 'mainly_pantry' as const,
    useSoon: false,
    preferences: { diet: ['vegan'], allergens: [], meal_preferences: { cooking_time: ['Up to 30 min'] } },
    keywords: ['high_protein'],
    familyContext: false,
    avoidanceTerms: [] as string[],
    now: new Date('2026-10-24T12:00:00.000Z'),
    sampleQuality: async () => 1,
    quota: QUOTA,
    quotaExceeded: (detail: string | null) => new Response(JSON.stringify({ quota: detail }), { status: 429 }),
    ...partial,
  };
}

Deno.test('rollout, source, and cache key stay in their lanes', async () => {
  assertEquals(readMealSource(undefined), 'ai');
  assertEquals(readMealSource('pool'), 'pool');
  assertEquals(readMealSource('AI'), 'invalid');
  assertEquals(rolloutPercent(undefined), 0);
  assertEquals(rolloutPercent('nope'), 0);
  assertEquals(rolloutPercent('101'), 0);
  assertEquals(rolloutPercent('100'), 100);
  assertEquals(await isUserInPoolRollout(USER, undefined), false);
  assertEquals(await isUserInPoolRollout(USER, '100'), true);
  const bucket = await rolloutBucket(USER);
  assertEquals(bucket, await rolloutBucket(USER));
  assertEquals(bucket >= 0 && bucket < 100, true);
  const key = poolCacheKey(RECIPE);
  assertEquals(key, `pool:${RECIPE}`);
  assertEquals(/^[0-9a-f]{64}$/.test(key), false);
  const open = await poolContextHash({
    familySlugs: ['rice'],
    mode: 'mainly_pantry',
    dietTags: ['vegan'],
    allergenGroups: [],
    explorationEligible: true,
  });
  const closed = await poolContextHash({
    familySlugs: ['rice'],
    mode: 'mainly_pantry',
    dietTags: ['vegan'],
    allergenGroups: [],
    explorationEligible: false,
  });
  assertEquals(open === closed, false);
});

Deno.test('MMR prefers a different family when the scores are close', () => {
  const similar: ScoredCandidate = {
    id: 'a' as RecipePoolId,
    status: 'verified',
    match: 1,
    quality: 1,
    score: 1,
    eligible: true,
  };
  const different: ScoredCandidate = {
    id: 'b' as RecipePoolId,
    status: 'verified',
    match: 1,
    quality: 1,
    score: 0.8,
    eligible: true,
  };
  const closed: ScoredCandidate = { ...different, id: 'c' as RecipePoolId, eligible: false };
  const families = new Map<string, readonly string[]>([
    ['a', ['rice']],
    ['b', ['beans']],
    ['c', ['beans']],
  ]);
  const ordered = orderPoolCandidates([similar, different, closed], families, [['rice']]);
  assertEquals(ordered.map((candidate) => candidate.id), ['b', 'a']);
});

Deno.test('pool serves a safe recipe and keeps retries stable', async () => {
  clearIngredientCatalogCache();
  const store = new Store();
  store.pool.push(recipe(RECIPE, 'Rice bowl'));
  store.lines.push(line(RECIPE));
  store.match.push({ id: RECIPE, status: 'verified', alpha: 4, beta: 2 });

  const first = await servePoolRecipe(store.client(), request());
  assertEquals(first.status, 200);
  const body = await first.json();
  assertEquals(body.source, 'pool');
  assertEquals(body.poolRecipeId, RECIPE);
  assertEquals(body.wasExploration, false);
  assertEquals(body.recipe.id, RECIPES_ROW);
  assertEquals(body.recipe.ingredients[0], {
    name: 'Rice',
    amount: 1,
    unit: 'cup',
    from_pantry: true,
    notes: null,
  });
  assertEquals(body.recipe.illustration_url, `https://cdn.test/${IMAGE}`);
  assertEquals(store.recipes[0]?.model, 'pool');
  assertEquals(store.recipes[0]?.cache_key, `pool:${RECIPE}`);
  const match = store.rpcs.find((call) => call.fn === 'match_pool_candidates');
  assertEquals(match?.args.p_limit, 30);
  assertEquals(match?.args.p_include_probation, true);
  assertEquals(match?.args.p_max_minutes, 30);
  assertEquals(match?.args.p_required_diets, ['vegan', 'high_protein']);

  store.pool[0].title = 'Changed bowl';
  const replay = await servePoolRecipe(store.client(), request());
  const replayed = await replay.json();
  assertEquals(replayed.poolRecipeId, RECIPE);
  assertEquals(store.recipes.length, 1);
  assertEquals(store.recipes[0]?.title, 'Rice bowl');
  assertEquals(store.serves.length, 1);
});

Deno.test('an existing key ignores a closed rollout', async () => {
  clearIngredientCatalogCache();
  const store = new Store();
  store.serves.push({
    user_id: USER,
    idempotency_key: 'serve-key',
    recipe_id: RECIPE,
    session_id: SESSION,
    recipes_row_id: RECIPES_ROW,
    was_exploration: false,
  });
  store.pool.push(recipe(RECIPE, 'Rice bowl'));
  store.lines.push(line(RECIPE));
  const response = await servePoolRecipe(store.client(), request({ poolEnabled: false }));
  assertEquals(response.status, 200);
  const body = await response.json();
  assertEquals(body.poolRecipeId, RECIPE);
  assertEquals(body.sessionId, SESSION);
  assertEquals(store.rpcs.length, 0);
});

Deno.test('a new request outside rollout does not open a session', async () => {
  const store = new Store();
  const response = await servePoolRecipe(store.client(), request({ poolEnabled: false, idempotencyKey: 'fresh' }));
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { status: 'pool_disabled' });
  assertEquals(store.sessions.length, 0);
  assertEquals(store.rpcs.length, 0);
});

Deno.test('missing and invalid keys fail before rollout', async () => {
  const missing = new Store();
  const required = await servePoolRecipe(missing.client(), request({ idempotencyKey: null, poolEnabled: false }));
  assertEquals(required.status, 400);
  assertEquals(await required.json(), { error: 'idempotency_key_required' });
  assertEquals(missing.reads, 0);

  const invalid = new Store();
  const rejected = await servePoolRecipe(invalid.client(), request({
    idempotencyKey: 'x'.repeat(201),
    poolEnabled: false,
  }));
  assertEquals(rejected.status, 400);
  assertEquals(await rejected.json(), { error: 'invalid_idempotency_key' });
  assertEquals(invalid.reads, 0);
});

Deno.test('an unrecognized pantry and no candidates is too small to match', async () => {
  clearIngredientCatalogCache();
  const store = new Store();
  const response = await servePoolRecipe(store.client(), request({
    pantryNames: ['zzzznotfood'],
    preferences: {},
    keywords: [],
  }));
  const body = await response.json();
  assertEquals(body.status, 'pool_empty');
  assertEquals(body.reason, 'pantry_too_small');
});

Deno.test('unmapped allergen text returns no safe candidate', async () => {
  clearIngredientCatalogCache();
  const store = new Store();
  const response = await servePoolRecipe(store.client(), request({
    preferences: { allergens: ['zzzznotfood'] },
    keywords: [],
  }));
  assertEquals(response.status, 200);
  const body = await response.json();
  assertEquals(body.status, 'pool_empty');
  assertEquals(body.reason, 'no_safe_candidates');
  assertEquals(typeof body.sessionId, 'string');
  assertEquals(store.sessions[0]?.exploration_eligible, false);
  assertEquals(store.rpcs.length, 0);
});

Deno.test('family context excludes probation and a text hit falls through', async () => {
  clearIngredientCatalogCache();
  const store = new Store();
  store.pool.push(recipe(OTHER, 'Peanut rice bowl'), recipe(RECIPE, 'Tomato rice bowl'));
  store.lines.push(line(OTHER), line(RECIPE));
  store.match.push(
    { id: OTHER, status: 'verified', alpha: 8, beta: 2 },
    { id: RECIPE, status: 'verified', alpha: 4, beta: 2 },
  );
  const response = await servePoolRecipe(store.client(), request({
    familyContext: true,
    preferences: { allergens: ['peanuts'], diet: [], meal_preferences: {} },
    keywords: [],
    avoidanceTerms: ['peanuts'],
  }));
  const body = await response.json();
  assertEquals(body.poolRecipeId, RECIPE);
  assertEquals(store.rpcs[0]?.args.p_include_probation, false);
  assertEquals(store.recipes.length, 1);
  assertEquals(store.recipes[0]?.cache_key, `pool:${RECIPE}`);
});

Deno.test('a private or probation-only slate is not mirrored', async () => {
  clearIngredientCatalogCache();
  const store = new Store();
  store.pool.push(recipe(RECIPE, 'Hidden rice', 'probation'));
  store.lines.push(line(RECIPE));
  store.match.push({ id: RECIPE, status: 'probation', alpha: 4, beta: 2 });
  const response = await servePoolRecipe(store.client(), request({ familyContext: true, keywords: [], preferences: {} }));
  assertEquals((await response.json()).status, 'pool_empty');
  assertEquals(store.recipes.length, 0);

  store.pool[0] = recipe(RECIPE, 'Hidden rice', 'verified', true);
  store.match[0] = { id: RECIPE, status: 'verified', alpha: 4, beta: 2 };
  const hidden = await servePoolRecipe(store.client(), request({ idempotencyKey: 'next-key', keywords: [], preferences: {} }));
  assertEquals((await hidden.json()).status, 'pool_empty');
  assertEquals(store.recipes.length, 0);
});

Deno.test('the hourly cap is a typed 429 and a raced replay wins', async () => {
  clearIngredientCatalogCache();
  const limited = new Store();
  limited.pool.push(recipe(RECIPE, 'Rice bowl'));
  limited.lines.push(line(RECIPE));
  limited.match.push({ id: RECIPE, status: 'verified', alpha: 4, beta: 2 });
  limited.recordMessage = 'pool_hourly_limit';
  const response = await servePoolRecipe(limited.client(), request());
  assertEquals(response.status, 429);
  assertEquals(await response.json(), { error: 'pool_hourly_limit', code: 'POOL_HOURLY_LIMIT', limit: 60 });

  const raced = new Store();
  raced.pool.push(recipe(RECIPE, 'Rice bowl'), recipe(OTHER, 'Other bowl'));
  raced.lines.push(line(RECIPE), line(OTHER));
  raced.match.push({ id: RECIPE, status: 'verified', alpha: 4, beta: 2 });
  raced.replay = {
    recipe_id: OTHER,
    session_id: SESSION,
    recipes_row_id: RECIPES_ROW,
    was_exploration: false,
  };
  const replay = await servePoolRecipe(raced.client(), request({ idempotencyKey: 'race-key' }));
  const body = await replay.json();
  assertEquals(body.poolRecipeId, OTHER);
  assertEquals(body.recipe.title, 'Other bowl');
});

Deno.test('skipped recipes and the current session are excluded', async () => {
  clearIngredientCatalogCache();
  const families = ['rice'];
  const hash = await poolContextHash({
    familySlugs: families,
    mode: 'mainly_pantry',
    dietTags: ['high_protein', 'vegan'],
    allergenGroups: [],
    explorationEligible: true,
  });
  const store = new Store();
  store.sessions.push({
    id: SESSION,
    user_id: USER,
    context_hash: hash,
    exploration_eligible: true,
    expires_at: '2099-01-01T00:00:00.000Z',
    served_recipe_ids: [SERVED],
    served_count: 1,
    exploration_count: 0,
  });
  store.interactions.push({
    user_id: USER,
    recipe_id: SKIPPED,
    event: 'skipped',
    created_at: '2026-10-20T12:00:00.000Z',
  });
  store.pool.push(recipe(RECIPE, 'Rice bowl'));
  store.lines.push(line(RECIPE));
  store.match.push({ id: RECIPE, status: 'verified', alpha: 4, beta: 2 });
  await servePoolRecipe(store.client(), request());
  const excluded = store.rpcs[0]?.args.p_excluded_ids;
  assertEquals(Array.isArray(excluded), true);
  assertEquals([...(excluded as string[])].sort(), [SERVED, SKIPPED].sort());
  assertEquals(store.sessions.length, 1);
});

function storedServe(store: Store, key = 'serve-key'): void {
  store.serves.push({
    user_id: USER,
    idempotency_key: key,
    recipe_id: RECIPE,
    session_id: SESSION,
    recipes_row_id: RECIPES_ROW,
    was_exploration: false,
  });
}

async function assertRefusedReplay(store: Store, partial: Record<string, unknown>): Promise<void> {
  const response = await servePoolRecipe(store.client(), request(partial));
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { status: 'pool_empty', sessionId: SESSION, reason: 'no_safe_candidates' });
  assertEquals(store.rpcs.length, 0);
  assertEquals(store.recipes.length, 0);
}

Deno.test('a replay is refused when the user has since added an allergen in the recipe', async () => {
  clearIngredientCatalogCache();
  const store = new Store();
  storedServe(store);
  store.pool.push({ ...recipe(RECIPE, 'Rice bowl'), allergen_groups: ['peanuts'] });
  store.lines.push(line(RECIPE));
  await assertRefusedReplay(store, {
    preferences: { allergens: ['peanuts'] },
    keywords: [],
    avoidanceTerms: ['peanuts'],
  });
});

Deno.test('a replay is refused for a household allergen from combined restrictions', async () => {
  clearIngredientCatalogCache();
  const store = new Store();
  storedServe(store);
  store.pool.push({ ...recipe(RECIPE, 'Rice bowl'), allergen_groups: ['peanuts'] });
  store.lines.push(line(RECIPE));
  await assertRefusedReplay(store, {
    preferences: { allergens: [], combined_restrictions: { allergens: ['peanuts'] } },
    keywords: [],
    avoidanceTerms: [],
  });
});

Deno.test('a replay is refused when the recipe text hits an avoidance term', async () => {
  clearIngredientCatalogCache();
  const store = new Store();
  storedServe(store);
  store.pool.push({ ...recipe(RECIPE, 'Peanut rice bowl'), allergen_groups: [] });
  store.lines.push(line(RECIPE));
  await assertRefusedReplay(store, { preferences: {}, keywords: [], avoidanceTerms: ['peanuts'] });
});

Deno.test('a replay is refused for unmapped allergen text, a closed or a private recipe', async () => {
  clearIngredientCatalogCache();
  const unmapped = new Store();
  storedServe(unmapped);
  unmapped.pool.push({ ...recipe(RECIPE, 'Rice bowl'), allergen_groups: [] });
  unmapped.lines.push(line(RECIPE));
  await assertRefusedReplay(unmapped, { preferences: { allergens: ['zzzznotfood'] }, keywords: [] });

  for (const row of [
    { ...recipe(RECIPE, 'Rice bowl'), status: 'suppressed', allergen_groups: [] },
    { ...recipe(RECIPE, 'Rice bowl'), status: 'blocked', allergen_groups: [] },
    { ...recipe(RECIPE, 'Rice bowl', 'verified', true), allergen_groups: [] },
    { ...recipe(RECIPE, 'Rice bowl'), allergen_groups: null },
  ]) {
    const store = new Store();
    storedServe(store);
    store.pool.push(row);
    store.lines.push(line(RECIPE));
    await assertRefusedReplay(store, { preferences: {}, keywords: [] });
  }
});

Deno.test('a raced replay of a recipe that now fails the check is refused', async () => {
  clearIngredientCatalogCache();
  const store = new Store();
  store.pool.push(
    { ...recipe(RECIPE, 'Rice bowl'), allergen_groups: [] },
    { ...recipe(OTHER, 'Other bowl'), allergen_groups: ['peanuts'] },
  );
  store.lines.push(line(RECIPE), line(OTHER));
  store.match.push({ id: RECIPE, status: 'verified', alpha: 4, beta: 2 });
  store.replay = { recipe_id: OTHER, session_id: SESSION, recipes_row_id: RECIPES_ROW, was_exploration: false };
  const response = await servePoolRecipe(store.client(), request({
    idempotencyKey: 'race-key',
    preferences: { allergens: ['peanuts'] },
    keywords: [],
    avoidanceTerms: ['peanuts'],
  }));
  const body = await response.json();
  assertEquals(body.status, 'pool_empty');
  assertEquals(body.reason, 'no_safe_candidates');
});

Deno.test('a replayed probation recipe is refused once the user has an allergen or family context', async () => {
  clearIngredientCatalogCache();
  for (const partial of [
    { preferences: { allergens: ['peanuts'] }, keywords: [] },
    { preferences: {}, keywords: [], familyContext: true },
  ]) {
    const store = new Store();
    storedServe(store);
    store.pool.push({ ...recipe(RECIPE, 'Rice bowl', 'probation'), allergen_groups: [] });
    store.lines.push(line(RECIPE));
    await assertRefusedReplay(store, partial);
  }
});

Deno.test('a pool serve is recorded with the meal quota window and limits', async () => {
  clearIngredientCatalogCache();
  const store = new Store();
  store.pool.push(recipe(RECIPE, 'Rice bowl'));
  store.lines.push(line(RECIPE));
  store.match.push({ id: RECIPE, status: 'verified', alpha: 4, beta: 2 });
  await servePoolRecipe(store.client(), request({
    familyContext: true,
    preferences: {},
    keywords: [],
    quota: { ...QUOTA, familyMonthlyLimit: 15 },
  }));
  const recorded = store.rpcs.find((call) => call.fn === 'record_pool_serve');
  assertEquals(recorded?.args.p_plan_tier, 'free');
  assertEquals(recorded?.args.p_day_start, QUOTA.dayStart);
  assertEquals(recorded?.args.p_month_start, QUOTA.monthStart);
  assertEquals(recorded?.args.p_daily_limit, 5);
  assertEquals(recorded?.args.p_monthly_limit, 60);
  assertEquals(recorded?.args.p_family_monthly_limit, 15);
  assertEquals(recorded?.args.p_uses_family_context, true);
});

Deno.test('an exhausted quota returns the meal quota response and serves nothing', async () => {
  clearIngredientCatalogCache();
  const store = new Store();
  store.pool.push(recipe(RECIPE, 'Rice bowl'), recipe(OTHER, 'Other bowl'));
  store.lines.push(line(RECIPE), line(OTHER));
  store.match.push(
    { id: RECIPE, status: 'verified', alpha: 4, beta: 2 },
    { id: OTHER, status: 'verified', alpha: 3, beta: 2 },
  );
  store.recordMessage = 'pool_quota_exceeded';
  store.recordDetails = '{"outcome":"quota_exceeded","error":"daily_quota_exceeded","daily":5,"limit":5}';
  const response = await servePoolRecipe(store.client(), request());
  assertEquals(response.status, 429);
  assertEquals(await response.json(), { quota: store.recordDetails });
  assertEquals(store.rpcs.filter((call) => call.fn === 'record_pool_serve').length, 1);
  assertEquals(store.serves.length, 0);
});

Deno.test('a recipe the user reported is never matched for that user again', async () => {
  clearIngredientCatalogCache();
  const REPORTED = 'abababab-abab-4bab-8bab-abababababab';
  const store = new Store();
  store.interactions.push(
    { user_id: USER, recipe_id: REPORTED, event: 'reported', created_at: '2025-01-01T00:00:00.000Z' },
    { user_id: USER, recipe_id: SKIPPED, event: 'skipped', created_at: '2025-01-01T00:00:00.000Z' },
  );
  store.pool.push(recipe(RECIPE, 'Rice bowl'));
  store.lines.push(line(RECIPE));
  store.match.push({ id: RECIPE, status: 'verified', alpha: 4, beta: 2 });
  await servePoolRecipe(store.client(), request());
  const excluded = store.rpcs.find((call) => call.fn === 'match_pool_candidates')?.args.p_excluded_ids;
  assertEquals(excluded, [REPORTED]);
});

function mealStore(rows: Array<[string, string, string[]]>): Store {
  clearIngredientCatalogCache();
  const store = new Store();
  for (const [id, title, mealTypes] of rows) {
    store.pool.push({ ...recipe(id, title), meal_types: mealTypes });
    store.lines.push(line(id));
    store.match.push({ id, status: 'verified', alpha: 2, beta: 2 });
  }
  return store;
}

const breakfastRequest = () =>
  request({ preferences: { diet: [], allergens: [], meal_preferences: { meal_type: ['Breakfast'] } }, keywords: [] });

Deno.test('a pool serve only offers recipes tagged with the requested meal type', async () => {
  const store = mealStore([
    [OTHER, 'Dinner Rice', ['dinner']],
    [RECIPE, 'Breakfast Rice', ['breakfast', 'snack']],
  ]);
  const body = await (await servePoolRecipe(store.client(), breakfastRequest())).json();
  assertEquals(body.recipe?.title, 'Breakfast Rice');
  assertEquals(store.serves.map((row) => row.recipe_id), [RECIPE]);
});

Deno.test('a pool with no recipe of the requested meal type is empty, untagged ones included', async () => {
  const store = mealStore([
    [RECIPE, 'Dinner Rice', ['dinner']],
    [OTHER, 'Untagged Rice', []],
  ]);
  const body = await (await servePoolRecipe(store.client(), breakfastRequest())).json();
  assertEquals(body.status, 'pool_empty');
  assertEquals(store.serves.length, 0);
});
