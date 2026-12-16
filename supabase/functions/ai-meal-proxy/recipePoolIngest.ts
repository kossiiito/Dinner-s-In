import { loadIngredientCatalog, type IngredientCatalogClient } from '../_shared/recipePool/ingredientCatalogDb.ts';
import {
  mapRecipeIngredients,
  textAllergenScan,
  type AliasIndex,
  type IngredientCatalog,
  type MapperDeps,
} from '../_shared/recipePool/ingredientMapper.ts';
import { moderateText } from '../_shared/recipePool/openaiModeration.ts';
import { poolQaReasons, type ModerationVerdict } from '../_shared/recipePool/poolQa.ts';
import { recipeContentHash } from '../_shared/recipePool/recipeContentHash.ts';
import type { MealType } from './recipePrompt.ts';

// Global from the Supabase edge runtime. waitUntil returns the task promise and must not be awaited.
declare const EdgeRuntime: {
  waitUntil<T>(promise: Promise<T>): Promise<T>;
};

const INGEST_FAILED = 'recipe pool ingest failed';
const PAGE_SIZE = 1000;
const MAX_PAGES = 20;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const POSITIVE_INT = /^[1-9]\d*$/;

export type PrivacyReason = 'custom_text' | 'child_profile' | 'family_share' | 'low_confidence_mapping';

export interface IngestPage {
  data: unknown;
  error: { message: string } | null;
}

export interface IngestFilter {
  eq(column: string, value: string | boolean): IngestFilter;
  in(column: string, values: readonly string[]): IngestFilter;
  overlaps(column: string, values: readonly string[]): IngestFilter;
  order(column: string, options?: { ascending?: boolean }): IngestFilter;
  range(from: number, to: number): PromiseLike<IngestPage>;
}

export interface IngestUpdate extends PromiseLike<IngestPage> {
  eq(column: string, value: string): IngestUpdate;
}

export interface IngestSupabase {
  from(table: string): {
    select(columns: string): IngestFilter;
    update(values: Record<string, unknown>): IngestUpdate;
  };
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string } | null }>;
}

export interface IngestRecipe {
  title: string;
  minutes?: number;
  servings?: number;
  ingredients: ReadonlyArray<{ name: string; amount: number; unit: string; notes?: string | null }>;
  steps: readonly string[];
  nutrition_per_100g?: unknown;
}

export interface PrivacyFlags {
  customText: boolean;
  childProfile: boolean;
  familyShare: boolean;
}

export interface IngestRequest extends PrivacyFlags {
  poolRecipeId: string;
  userId: string;
  cacheKey: string;
  model: string;
  promptVersion: string;
  dailyCap: number;
  recipe: IngestRecipe;
  /** The meal the recipe was generated for; pool serves match on it. */
  mealType?: MealType | null;
  catalog?: { catalog: IngredientCatalog; aliases: AliasIndex };
}

export interface IngestDeps {
  moderate(text: string): Promise<ModerationVerdict>;
}

/** RECIPE_POOL_AI_DRAFT_DAILY_CAP. Anything but a positive integer turns ingest off. */
export function parseDailyCap(raw: string | undefined): number | null {
  const value = raw?.trim() ?? '';
  if (!POSITIVE_INT.test(value)) return null;
  const cap = Number(value);
  return Number.isSafeInteger(cap) ? cap : null;
}

export function privacyReasons(flags: PrivacyFlags, publicEligible: boolean): PrivacyReason[] {
  const reasons: PrivacyReason[] = [];
  if (flags.customText) reasons.push('custom_text');
  if (flags.childProfile) reasons.push('child_profile');
  if (flags.familyShare) reasons.push('family_share');
  if (!publicEligible) reasons.push('low_confidence_mapping');
  return reasons;
}

export async function runRecipePoolIngest(
  client: IngestSupabase,
  input: IngestRequest,
  deps: IngestDeps = defaultDeps(),
): Promise<void> {
  if (!UUID.test(input.userId) || !UUID.test(input.poolRecipeId) || !input.cacheKey) fail();
  if (!Number.isSafeInteger(input.dailyCap) || input.dailyCap < 1) fail();
  const recipe = boundedRecipe(input.recipe);

  const loaded = input.catalog ?? (await loadIngredientCatalog(catalogClient(client), 'en-US'));
  const mapperDeps: MapperDeps = {
    catalog: loaded.catalog,
    aliases: loaded.aliases,
    locale: 'en-US',
    textAllergenScan,
    rng: () => 0,
  };
  const mapped = mapRecipeIngredients(
    recipe.ingredients.map((item) => ({
      kind: 'structured' as const,
      name: item.name,
      amount: item.amount,
      unit: item.unit,
      notes: item.notes ?? null,
    })),
    mapperDeps,
  );

  const contentHash = await recipeContentHash({
    title: recipe.title,
    steps: recipe.steps,
    servings: recipe.servings,
    lines: mapped.lines.map((line) => ({
      position: line.position,
      slug: line.ingredient_slug,
      rawText: line.raw_text,
      amount: line.amount,
      unit: line.unit,
    })),
  });

  const cores = [...new Set(
    mapped.lines.filter((line) => line.role === 'core' && line.ingredient_slug).map((line) => String(line.ingredient_slug)),
  )].sort();
  const prior = cores.length === 0 ? [] : await loadPrior(client, cores);
  const moderation = await deps.moderate(
    [recipe.title, ...recipe.steps, ...mapped.lines.map((line) => line.raw_text)].join('\n'),
  );
  const qaReasons = poolQaReasons({
    title: recipe.title,
    steps: recipe.steps,
    ingredientNames: recipe.ingredients.map((item) => item.name),
    lines: mapped.lines,
    publicEligible: mapped.publicEligible,
    extraAllergenGroups: mapped.extraAllergenGroups,
    catalog: loaded.catalog,
    prior,
    moderation,
  });

  const result = await client.rpc('create_ai_pool_draft', {
    p_id: input.poolRecipeId,
    p_creator: input.userId,
    p_global_cap: input.dailyCap,
    p_recipe: {
      title: recipe.title,
      steps: recipe.steps,
      servings: recipe.servings,
      total_minutes: recipe.totalMinutes,
      nutrition_per_100g: recipe.nutrition,
      content_hash: contentHash,
      generation_key: input.cacheKey,
      model: input.model,
      prompt_version: input.promptVersion,
    },
    p_lines: mapped.lines,
    p_privacy_reasons: privacyReasons(input, mapped.publicEligible),
    p_extra_allergens: mapped.extraAllergenGroups,
    p_qa_reasons: qaReasons,
  });
  if (result.error) fail();

  // create_ai_pool_draft stores no meal type. Drafts are still editable; a private
  // one is already published, matches no serve, and is left alone by the status filter.
  if (result.data != null && input.mealType) {
    const tagged = await client
      .from('recipe_pool')
      .update({ meal_types: [input.mealType] })
      .eq('id', input.poolRecipeId)
      .eq('status', 'draft');
    if (tagged.error) fail();
  }
}

export async function guardRecipePoolIngest(
  client: IngestSupabase,
  input: IngestRequest,
  deps?: IngestDeps,
): Promise<void> {
  try {
    await runRecipePoolIngest(client, input, deps);
  } catch {
    console.error('recipe_pool_ingest_failed');
  }
}

export function scheduleRecipePoolIngest(client: object, input: IngestRequest, deps?: IngestDeps): void {
  if (typeof EdgeRuntime === 'undefined' || typeof EdgeRuntime.waitUntil !== 'function') {
    throw new Error('recipe pool ingest runtime missing');
  }
  void EdgeRuntime.waitUntil(guardRecipePoolIngest(adaptIngestClient(client), input, deps));
}

function defaultDeps(): IngestDeps {
  return { moderate: (text) => moderateText(text, Deno.env.get('OPENAI_API_KEY')) };
}

/** Same bounds as the recipe_pool checks, so a bad body stops here and not in SQL. */
function boundedRecipe(recipe: IngestRecipe): {
  title: string;
  steps: string[];
  servings: number;
  totalMinutes: number | null;
  ingredients: IngestRecipe['ingredients'];
  nutrition: Record<string, unknown> | null;
} {
  const title = typeof recipe.title === 'string' ? recipe.title.trim() : '';
  if (title.length < 3 || title.length > 120) fail();
  if (!Array.isArray(recipe.steps) || recipe.steps.length < 1 || recipe.steps.length > 30) fail();
  if (recipe.steps.some((step) => typeof step !== 'string' || !step.trim())) fail();
  if (!Array.isArray(recipe.ingredients) || recipe.ingredients.length < 1 || recipe.ingredients.length > 60) fail();
  const servings = recipe.servings;
  if (typeof servings !== 'number' || !Number.isInteger(servings) || servings < 1 || servings > 12) fail();
  const minutes = recipe.minutes;
  const totalMinutes =
    typeof minutes === 'number' && Number.isInteger(minutes) && minutes >= 1 && minutes <= 720 ? minutes : null;
  const nutrition =
    recipe.nutrition_per_100g && typeof recipe.nutrition_per_100g === 'object' && !Array.isArray(recipe.nutrition_per_100g)
      ? (recipe.nutrition_per_100g as Record<string, unknown>)
      : null;
  return { title, steps: [...recipe.steps], servings, totalMinutes, ingredients: recipe.ingredients, nutrition };
}

async function loadPrior(
  client: IngestSupabase,
  cores: readonly string[],
): Promise<Array<{ title: string; slugs: string[] }>> {
  const prior: Array<{ title: string; slugs: string[] }> = [];
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const from = page * PAGE_SIZE;
    const result = await client
      .from('recipe_pool')
      .select('title, all_ingredient_slugs')
      .in('status', ['probation', 'verified'])
      .overlaps('core_slugs', cores)
      .order('id', { ascending: true })
      .range(from, from + PAGE_SIZE - 1);
    if (result.error || !Array.isArray(result.data)) fail();
    for (const row of result.data) {
      const record = asRecord(row);
      const slugs = record.all_ingredient_slugs;
      if (typeof record.title !== 'string' || !Array.isArray(slugs)) fail();
      prior.push({ title: record.title, slugs: slugs.filter((value): value is string => typeof value === 'string') });
    }
    if (result.data.length < PAGE_SIZE) return prior;
  }
  // Too many overlapping rows to compare: stop rather than skip the near-duplicate check.
  return fail();
}

function catalogClient(client: IngestSupabase): IngredientCatalogClient {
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

function adaptIngestClient(source: object): IngestSupabase {
  return {
    from(table) {
      const query = asRecord(call(source, 'from', [table]));
      return {
        select(columns) {
          return adaptFilter(asRecord(call(query, 'select', [columns])));
        },
        update(values) {
          return adaptUpdate(asRecord(call(query, 'update', [values])));
        },
      };
    },
    rpc(fn, args) {
      return asPage(call(source, 'rpc', [fn, args]));
    },
  };
}

function adaptFilter(source: Record<string, unknown>): IngestFilter {
  const next = (name: string, args: readonly unknown[]) => adaptFilter(asRecord(call(source, name, args)));
  return {
    eq: (column, value) => next('eq', [column, value]),
    in: (column, values) => next('in', [column, values]),
    overlaps: (column, values) => next('overlaps', [column, values]),
    order: (column, options) => next('order', [column, options]),
    range: (from, to) => asPage(call(source, 'range', [from, to])),
  };
}

function adaptUpdate(source: Record<string, unknown>): IngestUpdate {
  return {
    eq: (column, value) => adaptUpdate(asRecord(call(source, 'eq', [column, value]))),
    then: (onfulfilled, onrejected) => asPage(source).then(onfulfilled, onrejected),
  };
}

function call(source: object, name: string, args: readonly unknown[]): unknown {
  const fn = asRecord(source)[name];
  if (typeof fn !== 'function') fail();
  return Reflect.apply(fn, source, [...args]);
}

function asPage(value: unknown): PromiseLike<IngestPage> {
  if (!value || typeof value !== 'object' || !('then' in value) || typeof value.then !== 'function') fail();
  return (value as PromiseLike<unknown>).then((resolved) => {
    const page = asRecord(resolved);
    if (page.error == null) return { data: page.data, error: null };
    const error = asRecord(page.error);
    if (typeof error.message !== 'string') fail();
    return { data: page.data, error: { message: error.message } };
  });
}

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail();
  return value as Record<string, unknown>;
}

function fail(): never {
  throw new Error(INGEST_FAILED);
}
