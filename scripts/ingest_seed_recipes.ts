/**
 * Offline seed ingest. Default is dry-run; --apply writes only to local Supabase.
 *
 * File: JSON array, `{ license, attribution, recipes }`, or JSONL.
 * Allowed licenses: CC0, CC-BY 4.0 (and 1.0–3.0), public-domain, owned, purchased.
 * NC or ND aborts the file. CC-BY needs attribution, author, or source_url.
 * Rating fields: rating | average_rating | score (1–5) and
 * rating_count | review_count | ratings_total (integer > 0).
 */
import { join } from 'node:path';

import { seedMapperDeps } from '../supabase/functions/_shared/recipePool/seedCatalog.ts';
import {
  buildSeedReport,
  evaluateSeedRecipes,
  parseSeedFile,
  type AcceptedSeed,
  type RejectedSeed,
} from '../supabase/functions/_shared/recipePool/seedIngest.ts';
import type { RecipeIngredientInsert } from '../supabase/functions/_shared/recipePool/recipePool.types.ts';

interface DbClient {
  url: string;
  key: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function restUrl(client: DbClient, path: string, query: Record<string, string>): URL {
  const url = new URL(`rest/v1/${path}`, `${client.url}/`);
  for (const [name, value] of Object.entries(query)) url.searchParams.append(name, value);
  return url;
}

// Same PostgREST calls as supabase-js. The untyped client fails deno check.
async function rest(client: DbClient, method: string, path: string, query: Record<string, string>, body?: unknown, prefer?: string): Promise<unknown> {
  const headers = new Headers();
  headers.set('apikey', client.key);
  headers.set('Authorization', `Bearer ${client.key}`);
  headers.set('Accept', 'application/json');
  headers.set(method === 'GET' || method === 'HEAD' ? 'Accept-Profile' : 'Content-Profile', 'public');
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  if (prefer) headers.set('Prefer', prefer);
  const response = await fetch(restUrl(client, path, query), {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'parse error';
      throw new Error(`database response was not JSON: ${detail}`);
    }
  }
  if (!response.ok) {
    const message = isRecord(parsed) && typeof parsed.message === 'string' ? parsed.message : `database request failed (${response.status})`;
    throw new Error(message);
  }
  return parsed;
}

function readArgs(): { file: string; apply: boolean; outDir: string } {
  let file = 'seed_recipes.json';
  let outDir = join('scripts', 'out');
  let apply = false;
  const args = Deno.args;
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--apply') {
      apply = true;
      continue;
    }
    if (arg === '--file' || arg === '--out') {
      const value = args[index + 1];
      if (!value || value.startsWith('--')) throw new Error(`${arg} needs a value`);
      if (arg === '--file') file = value;
      else outDir = value;
      index += 1;
      continue;
    }
    throw new Error(`unknown argument ${arg}`);
  }
  return { file, apply, outDir };
}

function assertLocalSupabase(url: string): void {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch (error) {
    if (error instanceof TypeError) throw new Error('SUPABASE_URL is invalid');
    throw error;
  }
  if (parsed.username || parsed.password) throw new Error('SUPABASE_URL must not contain credentials');
  const host = parsed.hostname.toLowerCase();
  if (host !== 'localhost' && host !== '127.0.0.1' && host !== '::1') {
    throw new Error('ingest --apply refuses a non-local Supabase URL');
  }
}

function readInsertedId(data: unknown): string {
  const row = Array.isArray(data) ? data[0] : data;
  if (typeof row !== 'object' || row === null || !('id' in row) || typeof row.id !== 'string') {
    throw new Error('seed insert returned no id');
  }
  return row.id;
}

function readStatusRows(data: unknown): Array<{ id: string; status: string }> {
  if (data == null) return [];
  if (!Array.isArray(data)) throw new Error('seed lookup failed');
  const rows: Array<{ id: string; status: string }> = [];
  for (const item of data) {
    if (typeof item !== 'object' || item === null || !('id' in item) || !('status' in item)) {
      throw new Error('seed lookup failed');
    }
    if (typeof item.id !== 'string' || typeof item.status !== 'string') throw new Error('seed lookup failed');
    rows.push({ id: item.id, status: item.status });
  }
  return rows;
}

function readPositions(data: unknown): number[] {
  if (data == null) return [];
  if (!Array.isArray(data)) throw new Error('ingredient lookup failed');
  const positions: number[] = [];
  for (const item of data) {
    if (typeof item !== 'object' || item === null || !('position' in item) || typeof item.position !== 'number') {
      throw new Error('ingredient lookup failed');
    }
    positions.push(item.position);
  }
  return positions;
}

function poolRow(recipe: AcceptedSeed) {
  return {
    source: 'seed' as const,
    is_private: false,
    privacy_reasons: [] as string[],
    locale: 'en-US',
    title: recipe.title,
    steps: [...recipe.steps],
    servings: recipe.servings,
    total_minutes: recipe.totalMinutes,
    cuisine: recipe.cuisine,
    meal_types: [...recipe.mealTypes],
    nutrition_per_100g: null,
    content_hash: recipe.contentHash,
    external_source_ref: recipe.sourceRef,
    image_path: null,
    creator_id: null,
  };
}

function ingredientRows(recipeId: string, lines: readonly RecipeIngredientInsert[], existing: ReadonlySet<number>) {
  return lines.filter((line) => !existing.has(line.position)).map((line) => ({ ...line, recipe_id: recipeId }));
}

async function findByHash(client: DbClient, hash: string): Promise<{ id: string; status: string } | null> {
  const data = await rest(client, 'GET', 'recipe_pool', { select: 'id,status', content_hash: `eq.${hash}` });
  const rows = readStatusRows(data);
  return rows.find((row) => row.status === 'draft') ?? rows.find((row) => row.status === 'verified') ?? rows[0] ?? null;
}

async function insertIngredients(client: DbClient, rows: ReturnType<typeof ingredientRows>): Promise<void> {
  if (rows.length === 0) return;
  await rest(client, 'POST', 'recipe_ingredients', {}, rows, 'return=minimal');
}

async function publish(client: DbClient, id: string, extras: readonly string[]): Promise<void> {
  await rest(client, 'POST', 'rpc/publish_recipe_pool_version', {}, {
    p_id: id,
    p_target: 'verified',
    p_extra_allergens: [...extras],
    p_nutrition_tags: [] as string[],
  });
}

async function setPrior(client: DbClient, id: string, rating: number, count: number): Promise<void> {
  await rest(client, 'POST', 'rpc/set_seed_prior', {}, {
    p_id: id,
    p_rating: rating,
    p_rating_count: count,
  });
}

async function hasInteractions(client: DbClient, id: string): Promise<boolean> {
  const data = await rest(client, 'GET', 'user_recipe_interactions', {
    select: 'id',
    recipe_id: `eq.${id}`,
    limit: '1',
  });
  return Array.isArray(data) && data.length > 0;
}

function skipped(recipe: AcceptedSeed): RejectedSeed {
  return {
    sourceRef: recipe.sourceRef,
    title: recipe.title,
    reasons: ['duplicate_hash'],
    violations: [],
    blockers: [],
  };
}

async function applyAccepted(
  client: DbClient,
  recipes: readonly AcceptedSeed[],
): Promise<{ accepted: AcceptedSeed[]; skipped: RejectedSeed[]; resumedDrafts: number; priorRetried: number }> {
  const accepted: AcceptedSeed[] = [];
  const skippedRows: RejectedSeed[] = [];
  let resumedDrafts = 0;
  let priorRetried = 0;
  for (const recipe of recipes) {
    const existing = await findByHash(client, recipe.contentHash);
    if (!existing) {
      const inserted = await rest(client, 'POST', 'recipe_pool', { select: 'id' }, poolRow(recipe), 'return=representation');
      const id = readInsertedId(inserted);
      await insertIngredients(client, ingredientRows(id, recipe.lines, new Set()));
      await publish(client, id, recipe.extraAllergens);
      await setPrior(client, id, recipe.rating, recipe.ratingCount);
      accepted.push(recipe);
      continue;
    }
    if (existing.status === 'draft') {
      const data = await rest(client, 'GET', 'recipe_ingredients', { select: 'position', recipe_id: `eq.${existing.id}` });
      await insertIngredients(client, ingredientRows(existing.id, recipe.lines, new Set(readPositions(data))));
      await publish(client, existing.id, recipe.extraAllergens);
      await setPrior(client, existing.id, recipe.rating, recipe.ratingCount);
      accepted.push(recipe);
      resumedDrafts += 1;
      continue;
    }
    if (existing.status === 'verified' && !(await hasInteractions(client, existing.id))) {
      await setPrior(client, existing.id, recipe.rating, recipe.ratingCount);
      accepted.push(recipe);
      priorRetried += 1;
      continue;
    }
    skippedRows.push(skipped(recipe));
  }
  return { accepted, skipped: skippedRows, resumedDrafts, priorRetried };
}

async function main(): Promise<void> {
  const { file, apply, outDir } = readArgs();
  let text: string;
  try {
    text = await Deno.readTextFile(file);
  } catch (error) {
    if (error instanceof Deno.errors.NotFound) throw new Error(`seed file not found: ${file}`);
    throw error;
  }
  const plan = await evaluateSeedRecipes(parseSeedFile(text), seedMapperDeps());
  let accepted = plan.accepted;
  let rejected = plan.rejected;
  let resumedDrafts = 0;
  let priorRetried = 0;
  if (apply) {
    const url = Deno.env.get('SUPABASE_URL');
    const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!url || !key) throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required for --apply');
    assertLocalSupabase(url);
    const applied = await applyAccepted({ url: url.replace(/\/$/, ''), key }, accepted);
    accepted = applied.accepted;
    rejected = [...rejected, ...applied.skipped];
    resumedDrafts = applied.resumedDrafts;
    priorRetried = applied.priorRetried;
  }
  const report = {
    dryRun: !apply,
    ...buildSeedReport(accepted, rejected),
    unrecognized: plan.unrecognized,
    resumedDrafts,
    priorRetried,
  };
  await Deno.mkdir(outDir, { recursive: true });
  await Deno.writeTextFile(join(outDir, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
  await Deno.writeTextFile(join(outDir, 'rejects.json'), `${JSON.stringify(rejected, null, 2)}\n`);
  console.log(
    `accepted ${report.accepted}, rejected ${report.rejected}, near duplicates ${report.nearDuplicates}, unrecognized ${report.unrecognized.length}`,
  );
  console.log(`wrote ${join(outDir, 'report.json')}`);
}

if (import.meta.main) {
  try {
    await main();
  } catch (error) {
    const message = error instanceof Error ? error.message : 'seed ingest failed';
    console.error(message);
    Deno.exit(1);
  }
}
