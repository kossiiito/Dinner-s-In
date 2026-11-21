import { findCanonicalGroup } from './safePantry.ts';
import { loadIngredientCatalog, type IngredientCatalogClient } from '../_shared/recipePool/ingredientCatalogDb.ts';
import {
  mapPantryNames,
  type PantryMapping,
} from '../_shared/recipePool/pantryMapping.ts';
import {
  textAllergenScan,
  type AliasIndex,
  type IngredientCatalog,
  type MapperDeps,
} from '../_shared/recipePool/ingredientMapper.ts';
import {
  CONFIG,
  rankCandidates,
  poolThreshold,
  seededRng,
  type PlanTier,
  type RankCandidate,
  type RankPantryItem,
  type RankRecipeLine,
} from '../_shared/recipePool/poolRanking.ts';
import {
  ALLERGEN_GROUPS,
  DIET_TAGS,
  INGREDIENT_ROLES,
  type AllergenGroup,
  type DietTag,
  type IngredientRole,
  type IngredientSlug,
  type PoolPantryMode,
  type RecipePoolId,
} from '../_shared/recipePool/recipePool.types.ts';

// Global from the Supabase edge runtime. waitUntil returns the task promise and must not be awaited.
declare const EdgeRuntime: {
  waitUntil<T>(promise: Promise<T>): Promise<T>;
};

const SHADOW_FAILED = 'recipe pool shadow failed';
const PAGE_SIZE = 1000;
const MAX_PAGES = 20;
const LINE_CHUNK = 100;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const KEYWORD_TO_GROUP: Record<string, AllergenGroup> = {
  peanuts: 'peanuts',
  'tree nuts': 'tree_nuts',
  gluten: 'gluten',
  dairy: 'dairy',
  eggs: 'eggs',
  fish: 'fish',
  shellfish: 'shellfish',
  soy: 'soy',
  sesame: 'sesame',
  celery: 'celery',
  mustard: 'mustard',
  sulfites: 'sulfites',
  lupin: 'lupin',
  molluscs: 'molluscs',
};

const DIET_WORDS: Record<string, DietTag> = {
  vegetarian: 'vegetarian',
  vegan: 'vegan',
  pescatarian: 'pescatarian',
  keto: 'keto',
  high_protein: 'high_protein',
  gluten_free: 'gluten_free',
};

const COOKING_CAP_MINUTES: Record<string, number> = {
  'Up to 15 min': 15,
  'Up to 30 min': 30,
  'Up to 45 min': 45,
};

export interface ShadowPage {
  data: unknown;
  error: { message: string } | null;
}

export interface ShadowFilter {
  eq(column: string, value: string | boolean): ShadowFilter;
  in(column: string, values: readonly string[]): ShadowFilter;
  order(column: string, options?: { ascending?: boolean }): ShadowFilter;
  range(from: number, to: number): PromiseLike<ShadowPage>;
}

export interface ShadowSupabase {
  from(table: string): {
    select(columns: string): ShadowFilter;
    insert(row: Record<string, unknown>): PromiseLike<{ error: { message: string } | null }>;
  };
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string } | null }>;
}

export interface ShadowRequest {
  userId: string;
  planTier: PlanTier;
  pantryNames: readonly string[];
  pantryMode: PoolPantryMode;
  useSoon: boolean;
  preferences: Record<string, unknown>;
  keywords: readonly string[];
  familyContext: boolean;
  servedSource: 'ai_cache' | 'ai_generated';
  cacheKey: string;
  now?: Date;
  catalog?: { catalog: IngredientCatalog; aliases: AliasIndex };
}

export function resolveBlockedAllergens(terms: readonly string[], deps: MapperDeps): AllergenGroup[] | null {
  const found = new Set<AllergenGroup>();
  for (const term of terms) {
    const trimmed = term.trim();
    if (!trimmed) continue;
    const groups = groupsForTerm(trimmed, deps);
    if (groups.length === 0) return null;
    for (const group of groups) found.add(group);
  }
  return ALLERGEN_GROUPS.filter((group) => found.has(group));
}

export function requiredDietTags(values: readonly string[]): DietTag[] {
  const found = new Set<DietTag>();
  for (const value of values) {
    const key = value.trim().toLowerCase().replace(/[\s-]+/g, '_');
    const tag = DIET_WORDS[key];
    if (tag) found.add(tag);
  }
  return DIET_TAGS.filter((tag) => found.has(tag));
}

export function strictestMaxMinutes(values: readonly string[]): number | null {
  let strictest: number | null = null;
  for (const value of values) {
    const cap = COOKING_CAP_MINUTES[value];
    if (cap == null) continue;
    strictest = strictest == null ? cap : Math.min(strictest, cap);
  }
  return strictest;
}

export function daysUntilExpiry(isoDate: string, now: Date): number | null {
  const match = ISO_DATE.exec(isoDate.slice(0, 10));
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const expiryUtc = Date.UTC(year, month - 1, day);
  const probe = new Date(expiryUtc);
  if (probe.getUTCFullYear() !== year || probe.getUTCMonth() !== month - 1 || probe.getUTCDate() !== day) {
    return null;
  }
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const days = Math.round((expiryUtc - todayUtc) / 86_400_000);
  if (!Number.isFinite(days)) return null;
  return Math.max(0, days);
}

export async function runRecipePoolShadow(client: ShadowSupabase, input: ShadowRequest): Promise<void> {
  const started = performance.now();
  if (!UUID.test(input.userId) || !input.cacheKey) fail();
  const now = input.now ?? new Date();
  const deps = await mapperDeps(client, input);
  const mapped = mapPantryNames(input.pantryNames, deps);
  const mappedCount = mapped.filter((item) => item != null).length;
  const pantrySize = input.pantryNames.length;
  const mappedShare = pantrySize === 0 ? 0 : mappedCount / pantrySize;
  const blocked = resolveBlockedAllergens(allergenTerms(input.preferences), deps);
  const threshold = poolThreshold(input.planTier);
  if (blocked == null) {
    await insertDecision(client, decisionRow(input, {
      decision: 'skipped_unsafe',
      pantrySize,
      mappedShare,
      candidates: 0,
      bestRecipeId: null,
      bestMatch: null,
      bestScore: null,
      threshold,
      latencyMs: elapsedMs(started),
    }));
    return;
  }

  const expiries = await loadExpiries(client, input.userId, now);
  const pantry = zipPantry(input.pantryNames, mapped, expiries);
  const contextEligible = blocked.length === 0 && !input.familyContext;
  const rows = await matchCandidates(client, {
    families: uniqueFamilies(pantry),
    mode: input.pantryMode,
    blocked,
    diets: requiredDietTags([...dietTerms(input.preferences), ...input.keywords]),
    includeProbation: contextEligible,
    maxMinutes: strictestMaxMinutes(cookingTimes(input.preferences)),
  });
  const lines = await loadLines(client, rows.map((row) => row.id));
  const rng = await seededRng(
    `${CONFIG.ALGORITHM_VERSION}\u0000${input.userId}\u0000${input.cacheKey}\u0000${input.pantryMode}`,
  );
  const ranked = await rankCandidates({
    pantry,
    candidates: rows.map((row) => ({ ...row, lines: lines.get(row.id) ?? [] })),
    catalog: deps.catalog,
    useSoon: input.useSoon,
    shownIds: new Set<string>(),
    contextEligible,
    explorationShare: 0,
    tier: input.planTier,
    rng,
  });
  const best = ranked.decision === 'pool_empty' ? null : ranked.best;
  await insertDecision(client, decisionRow(input, {
    decision: ranked.decision,
    pantrySize,
    mappedShare,
    candidates: ranked.candidateCount,
    bestRecipeId: best?.id ?? null,
    bestMatch: best?.match ?? null,
    bestScore: best?.score ?? null,
    threshold: ranked.threshold,
    latencyMs: elapsedMs(started),
  }));
}

export async function guardRecipePoolShadow(client: ShadowSupabase, input: ShadowRequest): Promise<void> {
  try {
    await runRecipePoolShadow(client, input);
  } catch {
    console.error('recipe_pool_shadow_failed');
  }
}

export function scheduleRecipePoolShadow(client: object, input: ShadowRequest): void {
  if (typeof EdgeRuntime === 'undefined' || typeof EdgeRuntime.waitUntil !== 'function') {
    throw new Error('recipe pool shadow runtime missing');
  }
  void EdgeRuntime.waitUntil(guardRecipePoolShadow(adaptShadowClient(client), input));
}

function groupsForTerm(term: string, deps: MapperDeps): AllergenGroup[] {
  const groups = new Set<AllergenGroup>();
  const keyword = findCanonicalGroup(term);
  if (keyword) {
    const mapped = KEYWORD_TO_GROUP[keyword];
    if (mapped) groups.add(mapped);
  }
  const [hit] = mapPantryNames([term], deps);
  if (hit) {
    const row = deps.catalog.get(hit.slug);
    if (row) for (const group of row.allergen_groups) groups.add(group);
  }
  return [...groups];
}

async function mapperDeps(client: ShadowSupabase, input: ShadowRequest): Promise<MapperDeps> {
  const loaded = input.catalog ?? (await loadIngredientCatalog(catalogClient(client), 'en-US'));
  return {
    catalog: loaded.catalog,
    aliases: loaded.aliases,
    locale: 'en-US',
    textAllergenScan,
    rng: () => 0,
  };
}

function catalogClient(client: ShadowSupabase): IngredientCatalogClient {
  return {
    from(table) {
      return {
        select(columns: string) {
          return client.from(table).select(columns);
        },
      };
    },
  };
}

async function loadExpiries(
  client: ShadowSupabase,
  userId: string,
  now: Date,
): Promise<Map<string, number>> {
  const rows = await readPages((from, to) =>
    client
      .from('pantry_items')
      .select('name, estimated_expires_at')
      .eq('user_id', userId)
      .order('id', { ascending: true })
      .range(from, to),
  );
  const expiries = new Map<string, number>();
  for (const row of rows) {
    const record = asRecord(row);
    if (typeof record.name !== 'string') fail();
    if (typeof record.estimated_expires_at !== 'string') continue;
    const days = daysUntilExpiry(record.estimated_expires_at, now);
    if (days == null) continue;
    const key = nameKey(record.name);
    const previous = expiries.get(key);
    if (previous == null || days < previous) expiries.set(key, days);
  }
  return expiries;
}

async function matchCandidates(
  client: ShadowSupabase,
  args: {
    families: string[];
    mode: PoolPantryMode;
    blocked: readonly AllergenGroup[];
    diets: readonly DietTag[];
    includeProbation: boolean;
    maxMinutes: number | null;
  },
): Promise<RankCandidate[]> {
  const result = await client.rpc('match_pool_candidates', {
    p_pantry_families: args.families,
    p_mode: args.mode,
    p_blocked_allergens: [...args.blocked],
    p_required_diets: [...args.diets],
    p_excluded_ids: [],
    p_include_probation: args.includeProbation,
    p_max_minutes: args.maxMinutes,
    p_limit: CONFIG.candidateLimitDefault,
  });
  if (result.error || !Array.isArray(result.data)) fail();
  return result.data.map((row) => parseCandidate(row));
}

async function loadLines(
  client: ShadowSupabase,
  ids: readonly string[],
): Promise<Map<string, RankRecipeLine[]>> {
  const grouped = new Map<string, RankRecipeLine[]>();
  for (let offset = 0; offset < ids.length; offset += LINE_CHUNK) {
    const chunk = ids.slice(offset, offset + LINE_CHUNK);
    const rows = await readPages((from, to) =>
      client
        .from('recipe_ingredients')
        .select('recipe_id, ingredient_slug, role, is_optional')
        .in('recipe_id', chunk)
        .order('recipe_id', { ascending: true })
        .order('position', { ascending: true })
        .range(from, to),
    );
    for (const row of rows) {
      const parsed = parseLine(row);
      const list = grouped.get(parsed.recipeId) ?? [];
      list.push(parsed.line);
      grouped.set(parsed.recipeId, list);
    }
  }
  return grouped;
}

function zipPantry(
  names: readonly string[],
  mapped: ReadonlyArray<PantryMapping | null>,
  expiries: ReadonlyMap<string, number>,
): RankPantryItem[] {
  if (mapped.length !== names.length) fail();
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
  const seen = new Set<string>();
  for (const item of pantry) seen.add(item.familySlug);
  return [...seen].sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));
}

function decisionRow(
  input: ShadowRequest,
  row: {
    decision: 'pool' | 'ai' | 'pool_empty' | 'skipped_unsafe';
    pantrySize: number;
    mappedShare: number;
    candidates: number;
    bestRecipeId: string | null;
    bestMatch: number | null;
    bestScore: number | null;
    threshold: number;
    latencyMs: number;
  },
): Record<string, unknown> {
  return {
    user_id: input.userId,
    algorithm_version: CONFIG.ALGORITHM_VERSION,
    pantry_mode: input.pantryMode,
    plan_tier: input.planTier,
    pantry_size: row.pantrySize,
    mapped_share: round5(row.mappedShare),
    candidates: row.candidates,
    best_recipe_id: row.bestRecipeId,
    best_match: row.bestMatch == null ? null : round5(row.bestMatch),
    best_score: row.bestScore == null ? null : round5(row.bestScore),
    threshold: round5(row.threshold),
    decision: row.decision,
    served_source: input.servedSource,
    latency_ms: row.latencyMs,
  };
}

async function insertDecision(client: ShadowSupabase, row: Record<string, unknown>): Promise<void> {
  const result = await client.from('pool_shadow_decisions').insert(row);
  if (result.error) fail();
}

async function readPages(
  load: (from: number, to: number) => PromiseLike<ShadowPage>,
): Promise<unknown[]> {
  const rows: unknown[] = [];
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const from = page * PAGE_SIZE;
    const result = await load(from, from + PAGE_SIZE - 1);
    if (result.error || !Array.isArray(result.data)) fail();
    rows.push(...result.data);
    if (result.data.length < PAGE_SIZE) return rows;
  }
  return fail();
}

function parseCandidate(value: unknown): RankCandidate {
  const row = asRecord(value);
  const id = text(row.id);
  const status = text(row.status);
  const alpha = positive(row.alpha);
  const beta = positive(row.beta);
  if (!UUID.test(id) || (status !== 'verified' && status !== 'probation') || alpha == null || beta == null) {
    fail();
  }
  return {
    id: id as RecipePoolId,
    status,
    alpha,
    beta,
    lines: [],
  };
}

function parseLine(value: unknown): { recipeId: string; line: RankRecipeLine } {
  const row = asRecord(value);
  const recipeId = text(row.recipe_id);
  const role = text(row.role);
  if (!UUID.test(recipeId) || !isRole(role) || typeof row.is_optional !== 'boolean') fail();
  const slug = row.ingredient_slug == null ? null : text(row.ingredient_slug);
  if (slug != null && !/^[a-z][a-z0-9_]{1,62}$/.test(slug)) fail();
  return {
    recipeId,
    line: {
      slug: slug == null ? null : (slug as IngredientSlug),
      role,
      optional: row.is_optional,
    },
  };
}

function allergenTerms(preferences: Record<string, unknown>): string[] {
  const combined = asRecordOrEmpty(preferences.combined_restrictions);
  return [...stringList(preferences.allergens), ...stringList(combined.allergens)];
}

function dietTerms(preferences: Record<string, unknown>): string[] {
  const combined = asRecordOrEmpty(preferences.combined_restrictions);
  return [...stringList(preferences.diet), ...stringList(combined.diet_tags)];
}

function cookingTimes(preferences: Record<string, unknown>): string[] {
  const meal = asRecordOrEmpty(preferences.meal_preferences);
  return stringList(meal.cooking_time);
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

function asRecordOrEmpty(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail();
  return value as Record<string, unknown>;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function positive(value: unknown): number | null {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : Number.NaN;
  if (!Number.isFinite(parsed) || !(parsed > 0)) return null;
  return parsed;
}

function isRole(value: string): value is IngredientRole {
  return (INGREDIENT_ROLES as readonly string[]).includes(value);
}

function nameKey(name: string): string {
  return name.trim().toLowerCase();
}

function round5(value: number): number {
  if (!Number.isFinite(value)) fail();
  return Math.round(value * 100_000) / 100_000;
}

function elapsedMs(started: number): number {
  const elapsed = Math.round(performance.now() - started);
  if (!Number.isFinite(elapsed) || elapsed < 0) return 0;
  return Math.min(elapsed, 2_147_483_647);
}

function adaptShadowClient(source: object): ShadowSupabase {
  return {
    from(table) {
      const query = asRecord(call(source, 'from', [table]));
      return {
        select(columns) {
          return adaptFilter(asRecord(call(query, 'select', [columns])));
        },
        insert(row) {
          return asResult(call(query, 'insert', [row]));
        },
      };
    },
    rpc(fn, args) {
      return asResult(call(source, 'rpc', [fn, args]));
    },
  };
}

function adaptFilter(source: Record<string, unknown>): ShadowFilter {
  return {
    eq(column, value) {
      return adaptFilter(asRecord(call(source, 'eq', [column, value])));
    },
    in(column, values) {
      return adaptFilter(asRecord(call(source, 'in', [column, values])));
    },
    order(column, options) {
      return adaptFilter(asRecord(call(source, 'order', [column, options])));
    },
    range(from, to) {
      return asPage(call(source, 'range', [from, to]));
    },
  };
}

function call(source: object, name: string, args: readonly unknown[]): unknown {
  const fn = asRecord(source)[name];
  if (typeof fn !== 'function') fail();
  return Reflect.apply(fn, source, [...args]);
}

function asPage(value: unknown): PromiseLike<ShadowPage> {
  if (!value || typeof value !== 'object' || !('then' in value) || typeof value.then !== 'function') fail();
  return (value as PromiseLike<unknown>).then((resolved) => {
    const page = asRecord(resolved);
    if (page.error == null) return { data: page.data, error: null };
    const error = asRecord(page.error);
    if (typeof error.message !== 'string') fail();
    return { data: page.data, error: { message: error.message } };
  });
}

function asResult(value: unknown): PromiseLike<{ data: unknown; error: { message: string } | null }> {
  return asPage(value).then((page) => ({ data: page.data, error: page.error }));
}

function fail(): never {
  throw new Error(SHADOW_FAILED);
}
