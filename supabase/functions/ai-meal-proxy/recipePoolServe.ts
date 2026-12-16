import { loadIngredientCatalog, type IngredientCatalogClient } from '../_shared/recipePool/ingredientCatalogDb.ts';
import { textAllergenScan, type MapperDeps } from '../_shared/recipePool/ingredientMapper.ts';
import { mapPantryNames, type PantryMapping } from '../_shared/recipePool/pantryMapping.ts';
import {
  CONFIG as RANK_CONFIG,
  scoreCandidates,
  seededRng,
  type QualityDraw,
  type RankCandidate,
  type RankPantryItem,
  type RankRecipeLine,
  type ScoredCandidate,
} from '../_shared/recipePool/poolRanking.ts';
import { poolRecipeToBody, type PoolRecipeBody } from '../_shared/recipePool/poolRecipeToBody.ts';
import {
  INGREDIENT_ROLES,
  type IngredientRole,
  type IngredientSlug,
  type MetricUnit,
  type PoolPantryMode,
  type RecipePoolId,
  type UsDisplayHint,
} from '../_shared/recipePool/recipePool.types.ts';
import { recipeAllergenTextFields } from './recipeAllergenText.ts';
import { requestedMealType } from './recipePrompt.ts';
import { findAllergenViolations } from './safePantry.ts';
import {
  daysUntilExpiry,
  requiredDietTags,
  resolveBlockedAllergens,
  strictestMaxMinutes,
} from './recipePoolShadow.ts';

const POOL_SERVE_ALGORITHM = 'pool-serve-1';
const ILLUSTRATION_BUCKET = 'recipe-illustrations';
const MMR_LAMBDA = 0.3;
const DAY_MS = 24 * 60 * 60 * 1000;
const PAGE_SIZE = 1000;
const RECIPE_COLUMNS =
  'id, status, is_private, title, servings, total_minutes, steps, nutrition_per_100g, image_path, core_family_slugs, allergen_groups, meal_types';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const POOL_IMAGE = /^pool\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/;
const METRIC_UNITS = new Set<MetricUnit>(['g', 'ml', 'piece']);
const DISPLAY_HINTS = new Set<UsDisplayHint>(['cup', 'tbsp', 'tsp', 'fl_oz', 'oz', 'lb', 'piece', 'pinch']);

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-idempotency-key',
  'Content-Type': 'application/json',
};

interface PoolPage {
  data: unknown;
  error: { message: string; details?: string | null } | null;
}

interface PoolFilter extends PromiseLike<PoolPage> {
  eq(column: string, value: string | boolean): PoolFilter;
  in(column: string, values: readonly string[]): PoolFilter;
  gt(column: string, value: string): PoolFilter;
  gte(column: string, value: string): PoolFilter;
  order(column: string, options?: { ascending?: boolean }): PoolFilter;
  limit(count: number): PoolFilter;
  maybeSingle(): Promise<PoolPage>;
  single(): Promise<PoolPage>;
  range(from: number, to: number): Promise<PoolPage>;
}

interface PoolInsert {
  select(columns: string): { single(): Promise<PoolPage> };
}

interface PoolQuery {
  select(columns: string): PoolFilter;
  insert(row: Record<string, unknown>): PoolInsert;
  upsert(
    row: Record<string, unknown>,
    options: { onConflict: string; ignoreDuplicates: boolean },
  ): Promise<PoolPage>;
}

interface PoolServeClient {
  from(table: string): PoolQuery;
  rpc(fn: string, args: Record<string, unknown>): Promise<PoolPage>;
  storage: {
    from(bucket: string): {
      getPublicUrl(path: string): { data: { publicUrl: string } };
    };
  };
}

export interface PoolServeInput {
  userId: string;
  idempotencyKey: string | null;
  requestedSessionId: unknown;
  poolEnabled: boolean;
  pantryNames: readonly string[];
  pantryMode: PoolPantryMode;
  useSoon: boolean;
  preferences: Record<string, unknown>;
  keywords: readonly string[];
  familyContext: boolean;
  avoidanceTerms: readonly string[];
  now?: Date;
  sampleQuality?: QualityDraw;
  /** The same window and limits an AI generation reserves against. */
  quota: PoolServeQuota;
  /** Builds the AI path's 429 from the reservation body record_pool_serve refused with. */
  quotaExceeded: (detail: string | null) => Response;
}

export interface PoolServeQuota {
  planTier: 'free' | 'premium';
  dayStart: string;
  monthStart: string;
  dailyLimit: number;
  monthlyLimit: number;
  familyMonthlyLimit: number | null;
}

interface ServeSession {
  id: string;
  servedRecipeIds: string[];
  servedCount: number;
  explorationCount: number;
}

interface StoredServe {
  recipeId: string;
  sessionId: string;
  recipesRowId: string;
  wasExploration: boolean;
}

interface RecipeRecord {
  id: string;
  /** 'closed' is any status a fresh serve would not offer (suppressed, blocked, archived, ...). */
  status: 'probation' | 'verified' | 'closed';
  isPrivate: boolean;
  /** null when the stored value is not a string array, so callers fail closed. */
  allergenGroups: string[] | null;
  title: string;
  servings: number | null;
  totalMinutes: number | null;
  steps: readonly unknown[];
  nutrition: unknown;
  imagePath: string | null;
  coreFamilySlugs: string[];
  mealTypes: string[];
}

interface IngredientLine {
  recipeId: string;
  position: number;
  displayName: string;
  slug: string | null;
  role: IngredientRole;
  amount: number | null;
  unit: MetricUnit | null;
  isToTaste: boolean;
  optional: boolean;
  preparation: string | null;
  hint: UsDisplayHint | null;
}

type RecordOutcome =
  | { kind: 'served'; serve: StoredServe; replayed: boolean }
  | { kind: 'hourly' }
  | { kind: 'quota'; detail: string | null }
  | { kind: 'skip' }
  | { kind: 'full' };

export function readMealSource(value: unknown): 'ai' | 'pool' | 'invalid' {
  if (value == null) return 'ai';
  if (value === 'ai' || value === 'pool') return value;
  return 'invalid';
}

export function poolCacheKey(recipeId: string): string {
  return `pool:${recipeId.toLowerCase()}`;
}

export function rolloutPercent(value: string | undefined): number {
  if (value == null) return 0;
  const trimmed = value.trim();
  if (!/^\d{1,3}$/.test(trimmed)) return 0;
  const parsed = Number(trimmed);
  if (!Number.isInteger(parsed) || parsed > 100) return 0;
  return parsed;
}

export async function rolloutBucket(userId: string): Promise<number> {
  const hash = await sha256(userId);
  const value = Number.parseInt(hash.slice(0, 8), 16);
  if (!Number.isFinite(value)) throw new Error('pool_serve_failed');
  return value % 100;
}

export async function isUserInPoolRollout(userId: string, percentRaw: string | undefined): Promise<boolean> {
  const percent = rolloutPercent(percentRaw);
  if (percent <= 0) return false;
  if (percent >= 100) return true;
  return (await rolloutBucket(userId)) < percent;
}

export async function poolContextHash(input: {
  familySlugs: readonly string[];
  mode: string;
  dietTags: readonly string[];
  allergenGroups: readonly string[];
  explorationEligible: boolean;
}): Promise<string> {
  const payload = [
    uniqueSorted(input.familySlugs).join('\n'),
    input.mode,
    uniqueSorted(input.dietTags).join('\n'),
    uniqueSorted(input.allergenGroups).join('\n'),
    input.explorationEligible ? '1' : '0',
  ].join('\n--\n');
  return sha256(payload);
}

export function orderPoolCandidates(
  scored: readonly ScoredCandidate[],
  families: ReadonlyMap<string, readonly string[]>,
  shownFamilies: readonly (readonly string[])[],
): ScoredCandidate[] {
  const ranked = scored.filter((candidate) => candidate.eligible).map((candidate) => ({
    candidate,
    adjusted: candidate.score - MMR_LAMBDA * maxOverlap(families.get(candidate.id) ?? [], shownFamilies),
  }));
  ranked.sort((left, right) => {
    if (right.adjusted !== left.adjusted) return right.adjusted - left.adjusted;
    if (right.candidate.match !== left.candidate.match) return right.candidate.match - left.candidate.match;
    return compareText(left.candidate.id, right.candidate.id);
  });
  return ranked.map((entry) => entry.candidate);
}

export async function servePoolRecipe(source: object, input: PoolServeInput): Promise<Response> {
  try {
    return await serveChecked(adaptPoolClient(source), input);
  } catch {
    console.error('pool_serve_failed');
    return json(500, { error: 'pool_serve_failed' });
  }
}

async function serveChecked(client: PoolServeClient, input: PoolServeInput): Promise<Response> {
  const key = normalizeIdempotencyKey(input.idempotencyKey);
  if (key == null) return json(400, { error: 'idempotency_key_required' });
  if (key === 'invalid') return json(400, { error: 'invalid_idempotency_key' });

  // Replay is resolved before rollout so a retry still returns the recorded recipe.
  const existing = await findServe(client, input.userId, key);
  if (existing) return replayServe(client, input, existing);
  if (!input.poolEnabled) return json(200, { status: 'pool_disabled' });

  const requestedSessionId = readSessionId(input.requestedSessionId);
  if (requestedSessionId === 'invalid') return json(400, { error: 'invalid_session' });

  const now = input.now ?? new Date();
  const deps = await mapperDeps(client);
  const blocked = resolveBlockedAllergens(allergenTerms(input.preferences), deps);
  const diets = requiredDietTags([...dietTerms(input.preferences), ...input.keywords]);
  const explorationEligible = blocked != null && blocked.length === 0 && !input.familyContext;
  const mapped = mapPantryNames(input.pantryNames, deps);
  const expiries = await loadExpiries(client, input.userId, now);
  const pantry = zipPantry(input.pantryNames, mapped, expiries);
  const families = uniqueFamilies(pantry);
  const allergenGroups = blocked ?? [];
  const contextHash = await poolContextHash({
    familySlugs: families,
    mode: input.pantryMode,
    dietTags: diets,
    allergenGroups,
    explorationEligible,
  });
  const session = await findOrCreateSession(client, {
    userId: input.userId,
    requestedSessionId,
    contextHash,
    mode: input.pantryMode,
    families,
    diets,
    explorationEligible,
    now,
  });

  if (blocked == null) return json(200, { status: 'pool_empty', sessionId: session.id, reason: 'no_safe_candidates' });

  const excluded = await excludedRecipeIds(client, input.userId, session.servedRecipeIds, now);
  const mealType = requestedMealType(input.preferences);
  const matched = await matchCandidates(client, {
    families,
    mode: input.pantryMode,
    blocked: allergenGroups,
    diets,
    excluded,
    includeProbation: explorationEligible,
    maxMinutes: strictestMaxMinutes(cookingTimes(input.preferences)),
    // The RPC cannot filter by meal type, so ask for more and filter below.
    limit: mealType ? RANK_CONFIG.candidateLimitDefault : 30,
  });
  if (matched.length === 0) {
    const reason = families.length === 0 ? 'pantry_too_small' : 'no_safe_candidates';
    return json(200, { status: 'pool_empty', sessionId: session.id, reason });
  }

  const ids = matched.map((row) => row.id);
  const recipes = await loadRecipes(client, ids);
  const lines = await loadLines(client, ids);
  const candidates: RankCandidate[] = [];
  const familyMap = new Map<string, readonly string[]>();
  for (const row of matched) {
    const recipe = recipes.get(row.id);
    const recipeLines = lines.get(row.id) ?? [];
    if (!recipe || recipe.isPrivate || recipeLines.length === 0) continue;
    // An untagged recipe could be any meal, so it does not satisfy a picked one.
    if (mealType && !recipe.mealTypes.includes(mealType)) continue;
    familyMap.set(row.id, recipe.coreFamilySlugs);
    candidates.push({
      id: row.id as RecipePoolId,
      status: row.status,
      alpha: row.alpha,
      beta: row.beta,
      lines: recipeLines.map((line) => ({ slug: line.slug as IngredientSlug | null, role: line.role, optional: line.optional })),
    });
  }

  const shownFamilies = await loadShownFamilies(client, session.servedRecipeIds);
  const seed = await sha256(`${session.id}:${session.servedCount}`);
  const rng = await seededRng(seed);
  const explorationShare = session.servedCount === 0 ? 0 : session.explorationCount / session.servedCount;
  const scored = await scoreCandidates({
    pantry,
    candidates,
    catalog: deps.catalog,
    useSoon: input.useSoon,
    shownIds: new Set(session.servedRecipeIds),
    contextEligible: explorationEligible,
    explorationShare,
    rng,
    sampleQuality: input.sampleQuality,
  });
  const ordered = orderPoolCandidates(scored, familyMap, shownFamilies);
  const pantryFamilies = new Set(families);

  for (const candidate of ordered) {
    const recipe = recipes.get(candidate.id);
    const recipeLines = lines.get(candidate.id) ?? [];
    if (!recipe || recipe.isPrivate) continue;
    if (recipe.status === 'probation' && !explorationEligible) continue;
    const illustrationUrl = readIllustration(client, recipe.imagePath);
    const body = poolRecipeToBody({
      recipe: {
        id: recipe.id,
        title: recipe.title,
        servings: recipe.servings,
        totalMinutes: recipe.totalMinutes,
        steps: recipe.steps,
        nutrition: recipe.nutrition,
      },
      lines: recipeLines.map((line) => ({
        displayName: line.displayName,
        amount: line.amount,
        unit: line.unit,
        isToTaste: line.isToTaste,
        preparation: line.preparation,
        hint: line.hint,
        familySlug: familyOf(deps, line.slug),
      })),
      pantryFamilySlugs: pantryFamilies,
      illustrationUrl,
    });
    if (!body) continue;
    if (findAllergenViolations(recipeAllergenTextFields(body), input.avoidanceTerms).length > 0) continue;

    const recipesRowId = await mirrorRecipe(client, recipe.id, body);
    const recorded = await recordServe(client, {
      userId: input.userId,
      idempotencyKey: key,
      sessionId: session.id,
      recipeId: recipe.id,
      wasExploration: recipe.status === 'probation',
      recipesRowId,
      quota: input.quota,
      usesFamilyContext: input.familyContext,
    });
    if (recorded.kind === 'hourly') return hourlyLimit();
    if (recorded.kind === 'quota') return input.quotaExceeded(recorded.detail);
    if (recorded.kind === 'full') {
      return json(200, { status: 'pool_empty', sessionId: session.id, reason: 'no_safe_candidates' });
    }
    if (recorded.kind === 'skip') continue;
    if (recorded.replayed && recorded.serve.recipeId !== recipe.id) {
      return replayServe(client, input, recorded.serve);
    }
    return servedResponse(body, recorded.serve);
  }

  return json(200, { status: 'pool_empty', sessionId: session.id, reason: 'no_safe_candidates' });
}

// A replay can come long after the first serve, and the user's or the household's
// allergens may have changed since, so it passes the same gates as a fresh serve.
// The recorded key cannot record a second serve, so a refusal ends as pool_empty,
// which is what a fresh serve returns when every candidate fails.
async function replayServe(client: PoolServeClient, input: PoolServeInput, serve: StoredServe): Promise<Response> {
  const recipe = await loadRecipe(client, serve.recipeId);
  if (!recipe) throw new Error('pool_serve_failed');
  const deps = await mapperDeps(client);
  const blocked = resolveBlockedAllergens(allergenTerms(input.preferences), deps);
  if (!replayPassesGates(recipe, blocked, input.familyContext)) return refusedReplay(serve);
  const lines = await loadLines(client, [serve.recipeId]);
  const mapped = mapPantryNames(input.pantryNames, deps);
  const families = new Set(uniqueFamilies(zipPantry(input.pantryNames, mapped, new Map())));
  const body = poolRecipeToBody({
    recipe: {
      id: recipe.id,
      title: recipe.title,
      servings: recipe.servings,
      totalMinutes: recipe.totalMinutes,
      steps: recipe.steps,
      nutrition: recipe.nutrition,
    },
    lines: (lines.get(serve.recipeId) ?? []).map((line) => ({
      displayName: line.displayName,
      amount: line.amount,
      unit: line.unit,
      isToTaste: line.isToTaste,
      preparation: line.preparation,
      hint: line.hint,
      familySlug: familyOf(deps, line.slug),
    })),
    pantryFamilySlugs: families,
    illustrationUrl: readIllustration(client, recipe.imagePath),
  });
  if (!body) throw new Error('pool_serve_failed');
  if (findAllergenViolations(recipeAllergenTextFields(body), input.avoidanceTerms).length > 0) return refusedReplay(serve);
  return servedResponse(body, serve);
}

function replayPassesGates(recipe: RecipeRecord, blocked: readonly string[] | null, familyContext: boolean): boolean {
  if (recipe.status === 'closed' || recipe.isPrivate) return false;
  if (blocked == null || recipe.allergenGroups == null) return false;
  if (recipe.allergenGroups.some((group) => blocked.includes(group))) return false;
  // Same rule as the fresh path: probation recipes only reach users with no allergens and no family context.
  if (recipe.status === 'probation' && (blocked.length > 0 || familyContext)) return false;
  return true;
}

function refusedReplay(serve: StoredServe): Response {
  return json(200, { status: 'pool_empty', sessionId: serve.sessionId, reason: 'no_safe_candidates' });
}

function servedResponse(body: PoolRecipeBody, serve: StoredServe): Response {
  return json(200, {
    recipe: { ...body, id: serve.recipesRowId },
    source: 'pool',
    sessionId: serve.sessionId,
    poolRecipeId: body.poolRecipeId,
    wasExploration: serve.wasExploration,
  });
}

function hourlyLimit(): Response {
  return json(429, { error: 'pool_hourly_limit', code: 'POOL_HOURLY_LIMIT', limit: 60 });
}

async function findServe(client: PoolServeClient, userId: string, key: string): Promise<StoredServe | null> {
  const row = await maybeRow(
    client.from('recommendation_serves').select('recipe_id, session_id, recipes_row_id, was_exploration').eq('user_id', userId).eq('idempotency_key', key),
  );
  if (row == null) return null;
  return parseStoredServe(asRecord(row));
}

async function findOrCreateSession(
  client: PoolServeClient,
  input: {
    userId: string;
    requestedSessionId: string | null;
    contextHash: string;
    mode: PoolPantryMode;
    families: readonly string[];
    diets: readonly string[];
    explorationEligible: boolean;
    now: Date;
  },
): Promise<ServeSession> {
  const nowIso = input.now.toISOString();
  if (input.requestedSessionId) {
    const requested = await maybeRow(
      client
        .from('recommendation_sessions')
        .select('id, served_recipe_ids, served_count, exploration_count')
        .eq('id', input.requestedSessionId)
        .eq('user_id', input.userId)
        .eq('context_hash', input.contextHash)
        .eq('exploration_eligible', input.explorationEligible)
        .gt('expires_at', nowIso),
    );
    if (requested) return parseSession(asRecord(requested));
  }
  const found = await maybeRow(
    client
      .from('recommendation_sessions')
      .select('id, served_recipe_ids, served_count, exploration_count')
      .eq('user_id', input.userId)
      .eq('context_hash', input.contextHash)
      .eq('exploration_eligible', input.explorationEligible)
      .gt('expires_at', nowIso)
      .order('expires_at', { ascending: false })
      .limit(1),
  );
  if (found) return parseSession(asRecord(found));

  const inserted = await client
    .from('recommendation_sessions')
    .insert({
      user_id: input.userId,
      context_hash: input.contextHash,
      pantry_mode: input.mode,
      pantry_family_slugs: [...input.families],
      required_diet_tags: [...input.diets],
      exploration_eligible: input.explorationEligible,
      algorithm_version: POOL_SERVE_ALGORITHM,
    })
    .select('id, served_recipe_ids, served_count, exploration_count')
    .single();
  if (inserted.error || inserted.data == null) throw new Error('pool_serve_failed');
  return parseSession(asRecord(inserted.data));
}

async function excludedRecipeIds(
  client: PoolServeClient,
  userId: string,
  served: readonly string[],
  now: Date,
): Promise<string[]> {
  const since = new Date(now.getTime() - 14 * DAY_MS).toISOString();
  const rows = await readPaged(client, 'user_recipe_interactions', 'recipe_id, event, created_at', (query) =>
    query.eq('user_id', userId).in('event', ['skipped', 'disliked']).gte('created_at', since),
  );
  // A report hides the recipe for its reporter at once and for good; hiding it for
  // everyone is record_recipe_interaction's threshold. Reports are capped at 10 a day.
  const reported = await readPaged(client, 'user_recipe_interactions', 'recipe_id', (query) =>
    query.eq('user_id', userId).eq('event', 'reported'),
  );
  const ids = new Set(served);
  for (const row of [...rows, ...reported]) {
    const id = text(asRecord(row).recipe_id);
    if (UUID.test(id)) ids.add(id.toLowerCase());
  }
  return [...ids];
}

async function matchCandidates(
  client: PoolServeClient,
  args: {
    families: readonly string[];
    mode: PoolPantryMode;
    blocked: readonly string[];
    diets: readonly string[];
    excluded: readonly string[];
    includeProbation: boolean;
    maxMinutes: number | null;
    limit: number;
  },
): Promise<Array<{ id: string; status: 'probation' | 'verified'; alpha: number; beta: number }>> {
  const page = await client.rpc('match_pool_candidates', {
    p_pantry_families: [...args.families],
    p_mode: args.mode,
    p_blocked_allergens: [...args.blocked],
    p_required_diets: [...args.diets],
    p_excluded_ids: [...args.excluded],
    p_include_probation: args.includeProbation,
    p_max_minutes: args.maxMinutes,
    p_limit: args.limit,
  });
  if (page.error || !Array.isArray(page.data)) throw new Error('pool_serve_failed');
  return page.data.map((row) => parseMatch(asRecord(row)));
}

async function loadRecipes(client: PoolServeClient, ids: readonly string[]): Promise<Map<string, RecipeRecord>> {
  const rows = await readPaged(
    client,
    'recipe_pool',
    RECIPE_COLUMNS,
    (query) => query.in('id', ids),
  );
  const recipes = new Map<string, RecipeRecord>();
  for (const row of rows) {
    const recipe = parseRecipe(asRecord(row));
    if (recipe) recipes.set(recipe.id, recipe);
  }
  return recipes;
}

async function loadRecipe(client: PoolServeClient, id: string): Promise<RecipeRecord | null> {
  const row = await maybeRow(
    client
      .from('recipe_pool')
      .select(RECIPE_COLUMNS)
      .eq('id', id),
  );
  if (row == null) return null;
  return parseRecipe(asRecord(row), true);
}

async function loadLines(client: PoolServeClient, ids: readonly string[]): Promise<Map<string, IngredientLine[]>> {
  const rows = await readPaged(
    client,
    'recipe_ingredients',
    'recipe_id, position, display_name, ingredient_slug, role, amount, unit, is_to_taste, is_optional, preparation, us_display_hint',
    (query) => query.in('recipe_id', ids).order('position', { ascending: true }),
  );
  const grouped = new Map<string, IngredientLine[]>();
  for (const row of rows) {
    const line = parseLine(asRecord(row));
    if (!line) throw new Error('pool_serve_failed');
    const list = grouped.get(line.recipeId) ?? [];
    list.push(line);
    grouped.set(line.recipeId, list);
  }
  for (const list of grouped.values()) list.sort((left, right) => left.position - right.position);
  return grouped;
}

async function loadShownFamilies(client: PoolServeClient, ids: readonly string[]): Promise<string[][]> {
  if (ids.length === 0) return [];
  const rows = await readPaged(client, 'recipe_pool', 'id, core_family_slugs', (query) => query.in('id', ids));
  return rows.map((row) => stringList(asRecord(row).core_family_slugs));
}

async function loadExpiries(client: PoolServeClient, userId: string, now: Date): Promise<Map<string, number>> {
  const rows = await readPaged(client, 'pantry_items', 'name, estimated_expires_at', (query) => query.eq('user_id', userId));
  const expiries = new Map<string, number>();
  for (const row of rows) {
    const record = asRecord(row);
    if (typeof record.name !== 'string' || typeof record.estimated_expires_at !== 'string') continue;
    const days = daysUntilExpiry(record.estimated_expires_at, now);
    if (days == null) continue;
    const key = nameKey(record.name);
    const previous = expiries.get(key);
    if (previous == null || days < previous) expiries.set(key, days);
  }
  return expiries;
}

async function mirrorRecipe(client: PoolServeClient, recipeId: string, body: PoolRecipeBody): Promise<string> {
  const cacheKey = poolCacheKey(recipeId);
  const upserted = await client.from('recipes').upsert(
    { cache_key: cacheKey, title: body.title, body_json: body, model: 'pool' },
    { onConflict: 'cache_key', ignoreDuplicates: true },
  );
  if (upserted.error) throw new Error('pool_serve_failed');
  const row = await maybeRow(client.from('recipes').select('id').eq('cache_key', cacheKey));
  const id = text(asRecord(row).id).toLowerCase();
  if (!UUID.test(id)) throw new Error('pool_serve_failed');
  return id;
}

async function recordServe(
  client: PoolServeClient,
  args: {
    userId: string;
    idempotencyKey: string;
    sessionId: string;
    recipeId: string;
    wasExploration: boolean;
    recipesRowId: string;
    quota: PoolServeQuota;
    usesFamilyContext: boolean;
  },
): Promise<RecordOutcome> {
  const page = await client.rpc('record_pool_serve', {
    p_user_id: args.userId,
    p_idempotency_key: args.idempotencyKey,
    p_session_id: args.sessionId,
    p_recipe_id: args.recipeId,
    p_was_exploration: args.wasExploration,
    p_recipes_row_id: args.recipesRowId,
    p_plan_tier: args.quota.planTier,
    p_day_start: args.quota.dayStart,
    p_month_start: args.quota.monthStart,
    p_daily_limit: args.quota.dailyLimit,
    p_monthly_limit: args.quota.monthlyLimit,
    p_family_monthly_limit: args.quota.familyMonthlyLimit,
    p_uses_family_context: args.usesFamilyContext,
  });
  if (page.error?.message === 'pool_quota_exceeded') return { kind: 'quota', detail: page.error.details ?? null };
  if (page.error) return classifyRecordError(page.error.message);
  const row = firstRecord(page.data);
  if (!row) throw new Error('pool_serve_failed');
  const replayed = row.replayed === true;
  return { kind: 'served', serve: parseStoredServe(row), replayed };
}

function classifyRecordError(message: string): RecordOutcome {
  if (message === 'pool_hourly_limit') return { kind: 'hourly' };
  if (message === 'pool_serve_duplicate' || message === 'pool_serve_recipe' || message === 'pool_serve_exploration') {
    return { kind: 'skip' };
  }
  if (message === 'pool_serve_full') return { kind: 'full' };
  throw new Error('pool_serve_failed');
}

function readIllustration(client: PoolServeClient, imagePath: string | null): string | null {
  if (!imagePath || !POOL_IMAGE.test(imagePath)) return null;
  const url = client.storage.from(ILLUSTRATION_BUCKET).getPublicUrl(imagePath).data.publicUrl.trim();
  return url.length > 0 ? url : null;
}

async function mapperDeps(client: PoolServeClient): Promise<MapperDeps> {
  const loaded = await loadIngredientCatalog(catalogClient(client), 'en-US');
  return {
    catalog: loaded.catalog,
    aliases: loaded.aliases,
    locale: 'en-US',
    textAllergenScan,
    rng: () => 0,
  };
}

function catalogClient(client: PoolServeClient): IngredientCatalogClient {
  return {
    from(table) {
      return {
        select(columns) {
          return client.from(table).select(columns);
        },
      };
    },
  };
}

function familyOf(deps: MapperDeps, slug: string | null): string | null {
  if (!slug) return null;
  return deps.catalog.get(slug as IngredientSlug)?.family_slug ?? null;
}

function zipPantry(
  names: readonly string[],
  mapped: ReadonlyArray<PantryMapping | null>,
  expiries: ReadonlyMap<string, number>,
): RankPantryItem[] {
  if (mapped.length !== names.length) throw new Error('pool_serve_failed');
  const pantry: RankPantryItem[] = [];
  for (let index = 0; index < names.length; index += 1) {
    const hit = mapped[index];
    if (!hit) continue;
    pantry.push({
      slug: hit.slug,
      familySlug: hit.familySlug,
      daysUntilExpiry: expiries.get(nameKey(names[index])) ?? null,
    });
  }
  return pantry;
}

function uniqueFamilies(pantry: readonly RankPantryItem[]): string[] {
  return uniqueSorted(pantry.map((item) => item.familySlug));
}

function allergenTerms(preferences: Record<string, unknown>): string[] {
  const combined = recordOrEmpty(preferences.combined_restrictions);
  return [...stringList(preferences.allergens), ...stringList(combined.allergens)];
}

function dietTerms(preferences: Record<string, unknown>): string[] {
  const combined = recordOrEmpty(preferences.combined_restrictions);
  return [...stringList(preferences.diet), ...stringList(combined.diet_tags)];
}

function cookingTimes(preferences: Record<string, unknown>): string[] {
  return stringList(recordOrEmpty(preferences.meal_preferences).cooking_time);
}

function normalizeIdempotencyKey(value: string | null): string | null | 'invalid' {
  if (value == null) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > 200) return 'invalid';
  return trimmed;
}

function readSessionId(value: unknown): string | null | 'invalid' {
  if (value == null || value === '') return null;
  if (typeof value !== 'string') return 'invalid';
  const trimmed = value.trim().toLowerCase();
  if (!UUID.test(trimmed)) return 'invalid';
  return trimmed;
}

function parseStoredServe(row: Record<string, unknown>): StoredServe {
  const recipeId = text(row.recipe_id).toLowerCase();
  const sessionId = text(row.session_id).toLowerCase();
  const recipesRowId = text(row.recipes_row_id).toLowerCase();
  if (!UUID.test(recipeId) || !UUID.test(sessionId) || !UUID.test(recipesRowId) || typeof row.was_exploration !== 'boolean') {
    throw new Error('pool_serve_failed');
  }
  return { recipeId, sessionId, recipesRowId, wasExploration: row.was_exploration };
}

function parseSession(row: Record<string, unknown>): ServeSession {
  const id = text(row.id).toLowerCase();
  const servedCount = finiteNumber(row.served_count);
  const explorationCount = finiteNumber(row.exploration_count);
  if (!UUID.test(id) || servedCount == null || explorationCount == null) throw new Error('pool_serve_failed');
  return {
    id,
    servedRecipeIds: stringList(row.served_recipe_ids).map((recipeId) => recipeId.toLowerCase()).filter((recipeId) => UUID.test(recipeId)),
    servedCount,
    explorationCount,
  };
}

function parseMatch(row: Record<string, unknown>): { id: string; status: 'probation' | 'verified'; alpha: number; beta: number } {
  const id = text(row.id).toLowerCase();
  const status = text(row.status);
  const alpha = finiteNumber(row.alpha);
  const beta = finiteNumber(row.beta);
  if (!UUID.test(id) || (status !== 'probation' && status !== 'verified') || alpha == null || beta == null || !(alpha > 0) || !(beta > 0)) {
    throw new Error('pool_serve_failed');
  }
  return { id, status, alpha, beta };
}

function parseRecipe(row: Record<string, unknown>, allowClosed = false): RecipeRecord | null {
  const id = text(row.id).toLowerCase();
  const status = text(row.status);
  if (!UUID.test(id) || typeof row.is_private !== 'boolean' || typeof row.title !== 'string' || !Array.isArray(row.steps)) {
    return null;
  }
  const open = status === 'probation' || status === 'verified';
  if (!open && !allowClosed) return null;
  return {
    id,
    status: open ? status : 'closed',
    isPrivate: row.is_private,
    allergenGroups: strictStringList(row.allergen_groups),
    title: row.title,
    servings: wholeOrNull(row.servings),
    totalMinutes: wholeOrNull(row.total_minutes),
    steps: row.steps,
    nutrition: row.nutrition_per_100g ?? null,
    imagePath: typeof row.image_path === 'string' ? row.image_path : null,
    coreFamilySlugs: stringList(row.core_family_slugs),
    mealTypes: stringList(row.meal_types),
  };
}

function strictStringList(value: unknown): string[] | null {
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) return null;
  return value;
}

function parseLine(row: Record<string, unknown>): IngredientLine | null {
  const recipeId = text(row.recipe_id).toLowerCase();
  const role = text(row.role);
  const position = finiteNumber(row.position);
  if (!UUID.test(recipeId) || !isRole(role) || position == null || typeof row.is_to_taste !== 'boolean' || typeof row.is_optional !== 'boolean') {
    return null;
  }
  if (typeof row.display_name !== 'string') return null;
  const slug = row.ingredient_slug == null ? null : text(row.ingredient_slug);
  if (slug != null && !/^[a-z][a-z0-9_]{1,62}$/.test(slug)) return null;
  const unit = row.unit == null ? null : text(row.unit);
  if (unit != null && !METRIC_UNITS.has(unit as MetricUnit)) return null;
  const hint = row.us_display_hint == null ? null : text(row.us_display_hint);
  if (hint != null && !DISPLAY_HINTS.has(hint as UsDisplayHint)) return null;
  const preparation = row.preparation == null ? null : text(row.preparation);
  return {
    recipeId,
    position,
    displayName: row.display_name,
    slug,
    role,
    amount: row.amount == null ? null : finiteNumber(row.amount),
    unit: unit as MetricUnit | null,
    isToTaste: row.is_to_taste,
    optional: row.is_optional,
    preparation,
    hint: hint as UsDisplayHint | null,
  };
}

function maxOverlap(candidate: readonly string[], shown: readonly (readonly string[])[]): number {
  let max = 0;
  for (const other of shown) {
    const overlap = familyOverlap(candidate, other);
    if (overlap > max) max = overlap;
  }
  return max;
}

function familyOverlap(left: readonly string[], right: readonly string[]): number {
  const a = new Set(left);
  const b = new Set(right);
  let intersection = 0;
  for (const value of a) if (b.has(value)) intersection += 1;
  const union = a.size + b.size - intersection;
  if (union === 0) return 0;
  return intersection / union;
}

function uniqueSorted(values: readonly string[]): string[] {
  return [...new Set(values)].sort(compareText);
}

function compareText(left: string, right: string): number {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

function nameKey(name: string): string {
  return name.trim().toLowerCase();
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (trimmed) out.push(trimmed);
  }
  return out;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function finiteNumber(value: unknown): number | null {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : Number.NaN;
  if (!Number.isFinite(parsed)) return null;
  return parsed;
}

function wholeOrNull(value: unknown): number | null {
  const parsed = finiteNumber(value);
  if (parsed == null || !Number.isInteger(parsed)) return null;
  return parsed;
}

function isRole(value: string): value is IngredientRole {
  return (INGREDIENT_ROLES as readonly string[]).includes(value);
}

function recordOrEmpty(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('pool_serve_failed');
  return value as Record<string, unknown>;
}

function firstRecord(value: unknown): Record<string, unknown> | null {
  if (Array.isArray(value)) return value.length > 0 ? asRecord(value[0]) : null;
  if (value && typeof value === 'object') return asRecord(value);
  return null;
}

async function maybeRow(query: PoolFilter): Promise<unknown> {
  const page = await query.maybeSingle();
  if (page.error) throw new Error('pool_serve_failed');
  return page.data ?? null;
}

async function readPaged(
  client: PoolServeClient,
  table: string,
  columns: string,
  apply: (query: PoolFilter) => PoolFilter,
): Promise<unknown[]> {
  const rows: unknown[] = [];
  for (let page = 0; page < 20; page += 1) {
    const from = page * PAGE_SIZE;
    const result = await apply(client.from(table).select(columns)).range(from, from + PAGE_SIZE - 1);
    if (result.error || !Array.isArray(result.data)) throw new Error('pool_serve_failed');
    rows.push(...result.data);
    if (result.data.length < PAGE_SIZE) return rows;
  }
  throw new Error('pool_serve_failed');
}

async function sha256(input: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(hash))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

function adaptPoolClient(source: object): PoolServeClient {
  return {
    from(table) {
      const query = asRecord(call(source, 'from', [table]));
      return {
        select(columns) {
          return adaptFilter(asRecord(call(query, 'select', [columns])));
        },
        insert(row) {
          const inserted = asRecord(call(query, 'insert', [row]));
          return {
            select(columns) {
              const selected = asRecord(call(inserted, 'select', [columns]));
              return {
                single: () => asResult(call(selected, 'single', [])),
              };
            },
          };
        },
        upsert(row, options) {
          return asResult(call(query, 'upsert', [row, options]));
        },
      };
    },
    rpc(fn, args) {
      return asResult(call(source, 'rpc', [fn, args]));
    },
    storage: {
      from(bucket) {
        const storage = asRecord(asRecord(source).storage);
        const bucketApi = asRecord(call(storage, 'from', [bucket]));
        return {
          getPublicUrl(path) {
            const result = asRecord(call(bucketApi, 'getPublicUrl', [path]));
            const data = asRecord(result.data);
            if (typeof data.publicUrl !== 'string') throw new Error('pool_serve_failed');
            return { data: { publicUrl: data.publicUrl } };
          },
        };
      },
    },
  };
}

function adaptFilter(source: Record<string, unknown>): PoolFilter {
  const filter: PoolFilter = {
    eq(column, value) {
      return adaptFilter(asRecord(call(source, 'eq', [column, value])));
    },
    in(column, values) {
      return adaptFilter(asRecord(call(source, 'in', [column, values])));
    },
    gt(column, value) {
      return adaptFilter(asRecord(call(source, 'gt', [column, value])));
    },
    gte(column, value) {
      return adaptFilter(asRecord(call(source, 'gte', [column, value])));
    },
    order(column, options) {
      return adaptFilter(asRecord(call(source, 'order', [column, options])));
    },
    limit(count) {
      return adaptFilter(asRecord(call(source, 'limit', [count])));
    },
    maybeSingle() {
      return asResult(call(source, 'maybeSingle', []));
    },
    single() {
      return asResult(call(source, 'single', []));
    },
    range(from, to) {
      return asResult(call(source, 'range', [from, to]));
    },
    then(onfulfilled, onrejected) {
      return asResult(source).then(onfulfilled, onrejected);
    },
  };
  return filter;
}

function call(source: object, name: string, args: readonly unknown[]): unknown {
  const fn = asRecord(source)[name];
  if (typeof fn !== 'function') throw new Error('pool_serve_failed');
  return Reflect.apply(fn, source, [...args]);
}

function asResult(value: unknown): Promise<PoolPage> {
  if (!value || typeof value !== 'object' || !('then' in value) || typeof value.then !== 'function') {
    throw new Error('pool_serve_failed');
  }
  const awaited = value as PromiseLike<unknown>;
  return Promise.resolve(awaited).then((resolved) => {
    const page = asRecord(resolved);
    if (page.error == null) return { data: page.data, error: null };
    const error = asRecord(page.error);
    if (typeof error.message !== 'string') throw new Error('pool_serve_failed');
    const details = typeof error.details === 'string' ? error.details : null;
    return { data: page.data, error: { message: error.message, details } };
  });
}
