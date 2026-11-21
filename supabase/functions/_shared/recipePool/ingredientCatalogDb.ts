import type { AliasIndex, IngredientCatalog } from './ingredientMapper.ts';
import {
  ALLERGEN_GROUPS,
  DIET_TAGS,
  INGREDIENT_ROLES,
  type AllergenGroup,
  type DietTag,
  type IngredientAliasRow,
  type IngredientRole,
  type IngredientRow,
  type IngredientSlug,
} from './recipePool.types.ts';

const PAGE_SIZE = 1000;
const TTL_MS = 10 * 60 * 1000;
const SLUG_PATTERN = /^[a-z][a-z0-9_]{1,62}$/;
const ALIAS_SOURCES = new Set(['curated', 'seed_import', 'reviewed_auto']);

const INGREDIENT_COLUMNS =
  'slug, display_name, parent_slug, family_slug, depth, category, default_role, allergen_groups, diet_conflicts, density_g_per_ml, grams_per_piece, is_active';
const ALIAS_COLUMNS = 'id, alias, ingredient_slug, locale, confidence, source';

export interface CatalogPage {
  data: unknown;
  error: { message: string } | null;
}

/** Filters live on the builder returned by select(), which matches supabase-js. */
export interface CatalogFilter {
  eq(column: string, value: string | boolean): CatalogFilter;
  order(column: string, options?: { ascending?: boolean }): CatalogFilter;
  range(from: number, to: number): PromiseLike<CatalogPage>;
}

export interface IngredientCatalogClient {
  from(table: 'ingredients' | 'ingredient_aliases'): {
    select(columns: string): CatalogFilter;
  };
}

interface CacheEntry {
  expiresAt: number;
  catalog: IngredientCatalog;
  aliases: AliasIndex;
}

const cache = new Map<string, CacheEntry>();

export function clearIngredientCatalogCache(): void {
  cache.clear();
}

export function buildIngredientCatalog(rows: readonly IngredientRow[]): IngredientCatalog {
  const bySlug = new Map(rows.map((row) => [row.slug, row]));
  return {
    get(slug) {
      return bySlug.get(slug);
    },
  };
}

export function buildAliasIndex(rows: readonly IngredientAliasRow[]): AliasIndex {
  const exact = new Map<string, IngredientAliasRow>();
  const indexed = rows.map((row) => {
    const key = `${row.locale}\0${row.alias}`;
    if (exact.has(key)) throw new Error('ingredient catalog load failed: duplicate alias');
    exact.set(key, row);
    return { row, grams: trigrams(row.alias) };
  });
  return {
    exact(key, locale) {
      return exact.get(`${locale}\0${key}`);
    },
    fuzzy(key, limit) {
      if (limit <= 0) return [];
      const probe = trigrams(key);
      const scored: Array<{ row: IngredientAliasRow; similarity: number }> = [];
      for (const entry of indexed) {
        const similarity = trigramSimilarity(probe, entry.grams);
        if (similarity > 0) scored.push({ row: entry.row, similarity });
      }
      scored.sort((left, right) => {
        const delta = right.similarity - left.similarity;
        if (Math.abs(delta) > 1e-12) return delta;
        if (left.row.alias < right.row.alias) return -1;
        if (left.row.alias > right.row.alias) return 1;
        if (left.row.ingredient_slug < right.row.ingredient_slug) return -1;
        if (left.row.ingredient_slug > right.row.ingredient_slug) return 1;
        return 0;
      });
      return scored.slice(0, limit);
    },
  };
}

export async function loadIngredientCatalog(
  client: IngredientCatalogClient,
  locale: string,
): Promise<{ catalog: IngredientCatalog; aliases: AliasIndex }> {
  if (!locale.trim()) throw new Error('ingredient catalog load failed: locale is empty');
  const now = Date.now();
  const hit = cache.get(locale);
  if (hit && hit.expiresAt > now) return { catalog: hit.catalog, aliases: hit.aliases };

  const ingredientRows = await readPages((from, to) =>
    client
      .from('ingredients')
      .select(INGREDIENT_COLUMNS)
      .eq('is_active', true)
      .order('slug', { ascending: true })
      .range(from, to),
  );
  const aliasRows = await readPages((from, to) =>
    client
      .from('ingredient_aliases')
      .select(ALIAS_COLUMNS)
      .eq('locale', locale)
      .order('id', { ascending: true })
      .range(from, to),
  );

  const catalogRows = ingredientRows.map((row) => parseIngredient(row));
  const active = new Set(catalogRows.map((row) => row.slug));
  const aliases = aliasRows
    .map((row) => parseAlias(row, locale))
    .filter((row) => active.has(row.ingredient_slug));
  const built = {
    catalog: buildIngredientCatalog(catalogRows),
    aliases: buildAliasIndex(aliases),
  };
  cache.set(locale, { expiresAt: now + TTL_MS, catalog: built.catalog, aliases: built.aliases });
  return built;
}

async function readPages(
  load: (from: number, to: number) => PromiseLike<CatalogPage>,
): Promise<unknown[]> {
  const rows: unknown[] = [];
  for (let from = 0; from <= PAGE_SIZE * 50; from += PAGE_SIZE) {
    const page = await load(from, from + PAGE_SIZE - 1);
    if (page.error) throw new Error(`ingredient catalog load failed: ${page.error.message}`);
    const chunk = asArray(page.data);
    rows.push(...chunk);
    if (chunk.length < PAGE_SIZE) return rows;
  }
  throw new Error('ingredient catalog load failed: page limit exceeded');
}

function asArray(data: unknown): unknown[] {
  if (data == null) return [];
  if (!Array.isArray(data)) throw new Error('ingredient catalog load failed: expected rows');
  return data;
}

function parseIngredient(value: unknown): IngredientRow {
  const row = asRecord(value);
  if (row.is_active !== true) throw new Error('ingredient catalog load failed: inactive ingredient');
  return {
    slug: asSlug(row.slug),
    display_name: asText(row.display_name, 'display_name'),
    parent_slug: row.parent_slug == null ? null : asSlug(row.parent_slug),
    family_slug: asSlug(row.family_slug),
    depth: asDepth(row.depth),
    category: asText(row.category, 'category'),
    default_role: asRole(row.default_role),
    allergen_groups: asGroups(row.allergen_groups),
    diet_conflicts: asDiets(row.diet_conflicts),
    density_g_per_ml: asOptionalNumber(row.density_g_per_ml, 'density_g_per_ml'),
    grams_per_piece: asOptionalNumber(row.grams_per_piece, 'grams_per_piece'),
    is_active: true,
  };
}

function parseAlias(value: unknown, locale: string): IngredientAliasRow {
  const row = asRecord(value);
  const rowLocale = asText(row.locale, 'locale');
  if (rowLocale !== locale) throw new Error('ingredient catalog load failed: alias locale');
  const source = asText(row.source, 'source');
  if (!ALIAS_SOURCES.has(source)) throw new Error('ingredient catalog load failed: alias source');
  return {
    id: asId(row.id),
    alias: asText(row.alias, 'alias'),
    ingredient_slug: asSlug(row.ingredient_slug),
    locale: rowLocale,
    confidence: asConfidence(row.confidence),
    source: source as IngredientAliasRow['source'],
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  if (value == null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('ingredient catalog load failed: expected a row');
  }
  return value as Record<string, unknown>;
}

function asSlug(value: unknown): IngredientSlug {
  if (typeof value !== 'string' || !SLUG_PATTERN.test(value)) {
    throw new Error('ingredient catalog load failed: invalid slug');
  }
  return value as IngredientSlug;
}

function asText(value: unknown, column: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`ingredient catalog load failed: ${column}`);
  }
  return value;
}

function asRole(value: unknown): IngredientRole {
  if (typeof value !== 'string' || !INGREDIENT_ROLES.includes(value as IngredientRole)) {
    throw new Error('ingredient catalog load failed: default_role');
  }
  return value as IngredientRole;
}

function asGroups(value: unknown): AllergenGroup[] {
  return asStringList(value, 'allergen_groups').map((group) => {
    if (!ALLERGEN_GROUPS.includes(group as AllergenGroup)) {
      throw new Error('ingredient catalog load failed: allergen_groups');
    }
    return group as AllergenGroup;
  });
}

function asDiets(value: unknown): DietTag[] {
  return asStringList(value, 'diet_conflicts').map((tag) => {
    if (!DIET_TAGS.includes(tag as DietTag)) throw new Error('ingredient catalog load failed: diet_conflicts');
    return tag as DietTag;
  });
}

function asStringList(value: unknown, column: string): string[] {
  if (!Array.isArray(value)) throw new Error(`ingredient catalog load failed: ${column}`);
  return value.map((entry) => {
    if (typeof entry !== 'string') throw new Error(`ingredient catalog load failed: ${column}`);
    return entry;
  });
}

function asDepth(value: unknown): number {
  const depth = asNumber(value, 'depth');
  if (!Number.isInteger(depth) || depth < 0 || depth > 4) {
    throw new Error('ingredient catalog load failed: depth');
  }
  return depth;
}

function asId(value: unknown): number {
  const id = typeof value === 'string' ? Number(value) : value;
  if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0) {
    throw new Error('ingredient catalog load failed: alias id');
  }
  return id;
}

function asConfidence(value: unknown): number {
  const confidence = asNumber(value, 'confidence');
  if (!(confidence > 0 && confidence <= 1)) throw new Error('ingredient catalog load failed: confidence');
  return confidence;
}

function asOptionalNumber(value: unknown, column: string): number | null {
  if (value == null) return null;
  const parsed = asNumber(value, column);
  if (!(parsed > 0)) throw new Error(`ingredient catalog load failed: ${column}`);
  return parsed;
}

function asNumber(value: unknown, column: string): number {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : Number.NaN;
  if (!Number.isFinite(parsed)) throw new Error(`ingredient catalog load failed: ${column}`);
  return parsed;
}

function trigrams(value: string): Set<string> {
  const padded = `  ${value} `;
  const grams = new Set<string>();
  for (let index = 0; index <= padded.length - 3; index += 1) grams.add(padded.slice(index, index + 3));
  return grams;
}

function trigramSimilarity(left: Set<string>, right: Set<string>): number {
  if (left.size === 0 || right.size === 0) return 0;
  const [small, large] = left.size <= right.size ? [left, right] : [right, left];
  let shared = 0;
  for (const gram of small) if (large.has(gram)) shared += 1;
  const union = left.size + right.size - shared;
  return union === 0 ? 0 : shared / union;
}
