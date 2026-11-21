import { findCulinaryViolations } from '../../ai-meal-proxy/recipeNormalize.ts';

import { collapseText, recipeContentHash } from './recipeContentHash.ts';
import {
  mapRecipeIngredients,
  type IngredientInput,
  type MapperDeps,
  type MappingBlocker,
} from './ingredientMapper.ts';
import type { AllergenGroup, RecipeIngredientInsert } from './recipePool.types.ts';

const MEAL_TYPES = ['breakfast', 'lunch', 'dinner', 'snack', 'dessert'] as const;
const CUISINES = [
  'American',
  'Italian',
  'Mexican',
  'Asian',
  'Mediterranean',
  'Indian',
  'Middle Eastern',
  'Bulgarian',
] as const;
const PERMISSIVE_LICENSES = new Set(['cc0', 'cc0-1.0', 'public-domain', 'owned', 'purchased']);
const ATTRIBUTION_LICENSES = new Set([
  'cc-by',
  'cc-by-1.0',
  'cc-by-2.0',
  'cc-by-2.5',
  'cc-by-3.0',
  'cc-by-4.0',
]);
const STOP_WORDS = new Set([
  'with',
  'and',
  'from',
  'that',
  'this',
  'your',
  'best',
  'easy',
  'homemade',
  'classic',
  'style',
  'recipe',
]);

export class CorpusLicenseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CorpusLicenseError';
  }
}

export interface SeedDocument {
  license: string | null;
  attribution: string | null;
  recipes: unknown[];
}

export interface AcceptedSeed {
  sourceRef: string;
  title: string;
  cuisine: string | null;
  mealTypes: string[];
  servings: number;
  totalMinutes: number | null;
  steps: string[];
  contentHash: string;
  rating: number;
  ratingCount: number;
  extraAllergens: AllergenGroup[];
  lines: RecipeIngredientInsert[];
}

export interface RejectedSeed {
  sourceRef: string | null;
  title: string;
  reasons: string[];
  violations: string[];
  blockers: string[];
}

export interface SeedPlan {
  accepted: AcceptedSeed[];
  rejected: RejectedSeed[];
  unrecognized: Array<{ text: string; count: number }>;
}

export type LicenseClass = 'permissive' | 'attribution' | 'forbidden' | 'unknown';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function licenseKey(value: string): string {
  return value.trim().toLowerCase().replace(/[_/]+/g, '-').replace(/\s+/g, '-').replace(/-+/g, '-');
}

function isForbiddenLicense(key: string): boolean {
  const parts = new Set(key.split('-'));
  if (parts.has('nc') || parts.has('nd')) return true;
  return key.includes('noncommercial') || key.includes('noderivative');
}

export function classifyLicense(raw: string): LicenseClass {
  const key = licenseKey(raw);
  if (!key) return 'unknown';
  if (isForbiddenLicense(key)) return 'forbidden';
  if (PERMISSIVE_LICENSES.has(key)) return 'permissive';
  if (ATTRIBUTION_LICENSES.has(key)) return 'attribution';
  return 'unknown';
}

function assertAllowedLicense(raw: string, where: string): LicenseClass {
  const kind = classifyLicense(raw);
  const label = raw.trim().slice(0, 80);
  if (kind === 'forbidden') throw new CorpusLicenseError(`${where} forbids commercial use or derivatives: ${label}`);
  if (kind === 'unknown') throw new CorpusLicenseError(`${where} is not an allowed license: ${label}`);
  return kind;
}

export function significantWords(title: string): Set<string> {
  const words = title.toLowerCase().split(/[^a-z0-9]+/);
  const kept = new Set<string>();
  for (const word of words) {
    if (word.length >= 4 && !STOP_WORDS.has(word)) kept.add(word);
  }
  return kept;
}

export function jaccard(left: readonly string[], right: readonly string[]): number {
  const a = new Set(left);
  const b = new Set(right);
  let intersection = 0;
  for (const value of a) if (b.has(value)) intersection += 1;
  const union = a.size + b.size - intersection;
  if (union === 0) return 0;
  return intersection / union;
}

export function isNearDuplicate(
  title: string,
  slugs: readonly string[],
  prior: readonly { title: string; slugs: readonly string[] }[],
): boolean {
  const words = significantWords(title);
  for (const other of prior) {
    if (jaccard(slugs, other.slugs) < 0.85) continue;
    const otherWords = significantWords(other.title);
    for (const word of words) {
      if (otherWords.has(word)) return true;
    }
  }
  return false;
}

function readAttribution(record: Record<string, unknown>): string | null {
  for (const key of ['attribution', 'author', 'creator', 'source_url', 'url', 'license_url']) {
    const value = record[key];
    if (typeof value !== 'string') continue;
    const trimmed = value.trim().replace(/\s+/g, ' ');
    if (trimmed) return trimmed;
  }
  return null;
}

function readSourceId(record: Record<string, unknown>): string | null {
  for (const key of ['id', 'source_id', 'external_id']) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  }
  return null;
}

function sourceRef(record: Record<string, unknown>, index: number, attribution: string | null): string {
  const id = readSourceId(record) ?? `line:${index + 1}`;
  return attribution ? `${id} | ${attribution}` : id;
}

function looseTitle(record: Record<string, unknown>): string {
  const value = record.title ?? record.name;
  if (typeof value !== 'string') return '(untitled)';
  const title = value.trim().replace(/\s+/g, ' ');
  return title ? title.slice(0, 120) : '(untitled)';
}

function parseTitle(record: Record<string, unknown>): string | null {
  const value = record.title ?? record.name;
  if (typeof value !== 'string') return null;
  const title = value.trim().replace(/\s+/g, ' ');
  if (title.length < 3 || title.length > 120) return null;
  return title;
}

function parseSteps(value: unknown): string[] | null {
  if (typeof value === 'string') {
    const steps = value
      .split(/\r?\n/)
      .map((step) => step.trim())
      .filter((step) => step.length > 0);
    if (steps.length < 1 || steps.length > 30) return null;
    return steps;
  }
  if (!Array.isArray(value) || value.length < 1 || value.length > 30) return null;
  const steps: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') return null;
    const step = item.trim();
    if (!step) return null;
    steps.push(step);
  }
  return steps;
}

function parseLooseNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value !== 'string') return null;
  const match = value.trim().match(/^(\d+(?:\.\d+)?)(?:\s*[a-zA-Z]+)?$/);
  if (!match) return null;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) ? parsed : null;
}

function firstPresent(record: Record<string, unknown>, keys: readonly string[]): unknown {
  for (const key of keys) {
    if (!Object.prototype.hasOwnProperty.call(record, key)) continue;
    const value = record[key];
    if (value == null || value === '') continue;
    return value;
  }
  return undefined;
}

function parseCuisine(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const key = value.trim().toLowerCase().replace(/-/g, ' ').replace(/\s+/g, ' ');
  for (const cuisine of CUISINES) {
    if (cuisine.toLowerCase() === key) return cuisine;
  }
  return null;
}

function parseMealTypes(record: Record<string, unknown>): string[] | null {
  const raw = record.meal_types ?? record.meal_type;
  if (raw == null) return [];
  const list = Array.isArray(raw) ? raw : [raw];
  const values: string[] = [];
  for (const item of list) {
    if (typeof item !== 'string') return null;
    const key = item.trim().toLowerCase();
    if (!key) continue;
    if (!(MEAL_TYPES as readonly string[]).includes(key)) return null;
    if (!values.includes(key)) values.push(key);
  }
  return values;
}

function toIngredientInput(value: unknown): IngredientInput | null {
  if (typeof value === 'string') {
    const text = value.trim();
    return text ? { kind: 'raw', text } : null;
  }
  if (!isRecord(value)) return null;
  const text = typeof value.text === 'string' ? value.text.trim() : '';
  if (text) return { kind: 'raw', text };
  const name = typeof value.name === 'string' ? value.name.trim() : '';
  const unit = typeof value.unit === 'string' ? value.unit.trim() : '';
  const notes = typeof value.notes === 'string' && value.notes.trim() ? value.notes.trim() : null;
  if (name && typeof value.amount === 'number' && Number.isFinite(value.amount) && value.amount > 0 && unit) {
    return { kind: 'structured', name, amount: value.amount, unit, notes };
  }
  return name ? { kind: 'raw', text: name } : null;
}

function parseIngredients(value: unknown): IngredientInput[] | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > 60) return null;
  const inputs: IngredientInput[] = [];
  for (const item of value) {
    const input = toIngredientInput(item);
    if (!input) return null;
    inputs.push(input);
  }
  return inputs;
}

function blockerLabel(blocker: MappingBlocker): string {
  if (blocker.kind === 'low_confidence') return `low_confidence:${blocker.position}`;
  if (blocker.kind === 'allergen_mismatch') return `allergen_mismatch:${blocker.position}`;
  return `${blocker.kind}:${blocker.position}`;
}

function ingredientSlugs(lines: readonly RecipeIngredientInsert[]): string[] {
  const slugs = new Set<string>();
  for (const line of lines) {
    if (line.ingredient_slug) slugs.add(line.ingredient_slug);
  }
  return [...slugs].sort();
}

function coreCount(lines: readonly RecipeIngredientInsert[]): number {
  const cores = new Set<string>();
  for (const line of lines) {
    if (line.role === 'core' && line.ingredient_slug) cores.add(line.ingredient_slug);
  }
  return cores.size;
}

function tallyUnrecognized(lines: readonly RecipeIngredientInsert[], counts: Map<string, number>): void {
  for (const line of lines) {
    if (line.ingredient_slug != null) continue;
    const text = collapseText(line.display_name === 'Unknown' ? line.raw_text : line.display_name);
    if (!text) continue;
    counts.set(text, (counts.get(text) ?? 0) + 1);
  }
}

function isLicenseHeader(value: Record<string, unknown>): value is Record<string, unknown> & { license: string } {
  return typeof value.license === 'string' && value.title == null && value.name == null && value.ingredients == null && value.steps == null;
}

function parseJsonl(lines: readonly string[]): SeedDocument {
  let license: string | null = null;
  let attribution: string | null = null;
  const recipes: unknown[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (!line.trim()) continue;
    let value: unknown;
    try {
      value = JSON.parse(line);
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'parse error';
      throw new Error(`seed file line ${index + 1} is not valid JSON: ${detail}`);
    }
    if (!isRecord(value)) throw new Error(`seed file line ${index + 1} is not an object`);
    if (recipes.length === 0 && license == null && isLicenseHeader(value)) {
      license = value.license;
      attribution = readAttribution(value);
      continue;
    }
    recipes.push(value);
  }
  return { license, attribution, recipes };
}

function parseJsonValue(value: unknown): SeedDocument {
  if (Array.isArray(value)) return { license: null, attribution: null, recipes: value };
  if (!isRecord(value)) throw new Error('seed file must be a JSON array or object');
  if (Array.isArray(value.recipes)) {
    return {
      license: typeof value.license === 'string' ? value.license : null,
      attribution: readAttribution(value),
      recipes: value.recipes,
    };
  }
  return { license: typeof value.license === 'string' ? value.license : null, attribution: null, recipes: [value] };
}

export function parseSeedFile(text: string): SeedDocument {
  const trimmed = text.trim();
  if (!trimmed) throw new Error('seed file is empty');
  const lines = text.split(/\r?\n/);
  const jsonLines = lines.filter((line) => line.trim());
  if (jsonLines.length > 1 && jsonLines.every((line) => line.trim().startsWith('{'))) return parseJsonl(lines);
  try {
    return parseJsonValue(JSON.parse(trimmed));
  } catch (error) {
    if (error instanceof SyntaxError) {
      const detail = error.message;
      throw new Error(`seed file is not valid JSON: ${detail}`);
    }
    throw error;
  }
}

function reject(
  rejected: RejectedSeed[],
  source: string | null,
  title: string,
  reasons: string[],
  violations: string[] = [],
  blockers: string[] = [],
): void {
  rejected.push({ sourceRef: source, title, reasons, violations, blockers });
}

export async function evaluateSeedRecipes(doc: SeedDocument, deps: MapperDeps): Promise<SeedPlan> {
  if (doc.license) assertAllowedLicense(doc.license, 'corpus license');
  const accepted: AcceptedSeed[] = [];
  const rejected: RejectedSeed[] = [];
  const counts = new Map<string, number>();
  const seenHashes = new Set<string>();
  const acceptedDup: Array<{ title: string; slugs: string[] }> = [];

  for (let index = 0; index < doc.recipes.length; index += 1) {
    const value = doc.recipes[index];
    if (!isRecord(value)) {
      if (!doc.license) throw new CorpusLicenseError(`recipe ${index + 1} has no license`);
      reject(rejected, null, '(untitled)', ['invalid_recipe']);
      continue;
    }

    const recipeLicense = typeof value.license === 'string' ? value.license : doc.license;
    if (!recipeLicense) throw new CorpusLicenseError(`recipe ${index + 1} has no license`);
    const licenseKind = assertAllowedLicense(recipeLicense, `recipe ${index + 1} license`);
    const attribution = licenseKind === 'attribution' ? readAttribution(value) ?? doc.attribution : null;
    const ref = sourceRef(value, index, attribution);
    const titleLabel = looseTitle(value);
    const reasons: string[] = [];
    if (licenseKind === 'attribution' && !attribution) reasons.push('missing_attribution');

    const title = parseTitle(value);
    if (!title) reasons.push('invalid_title');
    const steps = parseSteps(value.steps ?? value.instructions);
    if (!steps) reasons.push('invalid_steps');
    const servingsRaw = parseLooseNumber(value.servings ?? value['yield']);
    const servings = servingsRaw == null ? null : Math.round(servingsRaw);
    if (servings == null || servings < 1 || servings > 12) reasons.push('invalid_servings');
    const minutesRaw = firstPresent(value, ['total_minutes', 'total_time', 'minutes', 'ready_in_minutes']);
    let totalMinutes: number | null = null;
    if (minutesRaw !== undefined) {
      const parsed = parseLooseNumber(minutesRaw);
      const minutes = parsed == null ? null : Math.round(parsed);
      if (minutes == null || minutes < 1 || minutes > 720) reasons.push('invalid_total_minutes');
      else totalMinutes = minutes;
    }
    const mealTypes = parseMealTypes(value);
    if (!mealTypes) reasons.push('invalid_meal_type');
    const inputs = parseIngredients(value.ingredients ?? value.ingredient_lines);
    if (!inputs) reasons.push('invalid_ingredients');

    const ratingRaw = firstPresent(value, ['rating', 'average_rating', 'score']);
    const countRaw = firstPresent(value, ['rating_count', 'review_count', 'ratings_total']);
    let rating: number | null = null;
    let ratingCount: number | null = null;
    if (ratingRaw === undefined || countRaw === undefined) reasons.push('missing_prior_data');
    else {
      const parsedRating = typeof ratingRaw === 'number' ? ratingRaw : parseLooseNumber(ratingRaw);
      const parsedCount = typeof countRaw === 'number' ? countRaw : parseLooseNumber(countRaw);
      let priorInvalid = false;
      if (parsedCount == null) priorInvalid = true;
      else if (parsedCount <= 0) reasons.push('missing_prior_data');
      else if (!Number.isInteger(parsedCount)) priorInvalid = true;
      else ratingCount = parsedCount;
      if (parsedRating == null || parsedRating < 1 || parsedRating > 5) priorInvalid = true;
      else rating = parsedRating;
      if (priorInvalid) reasons.push('invalid_prior');
    }

    if (reasons.length > 0 || !title || !steps || servings == null || !mealTypes || !inputs || rating == null || ratingCount == null) {
      reject(rejected, ref, title ?? titleLabel, reasons);
      continue;
    }

    const mapped = mapRecipeIngredients(inputs, deps);
    tallyUnrecognized(mapped.lines, counts);
    const publishReasons: string[] = [];
    if (!mapped.publicEligible) publishReasons.push('mapping_blocker');
    const violations = findCulinaryViolations({
      ingredients: mapped.lines.map((line) => ({ name: line.display_name })),
      steps,
    });
    if (violations.length > 0) publishReasons.push('rejected_culinary_violation');
    if (coreCount(mapped.lines) < 1 || coreCount(mapped.lines) > 6) publishReasons.push('core_count');
    if (publishReasons.length > 0) {
      reject(rejected, ref, title, publishReasons, violations, mapped.blockers.map(blockerLabel));
      continue;
    }

    const slugs = ingredientSlugs(mapped.lines);
    const contentHash = await recipeContentHash({
      title,
      steps,
      servings,
      lines: mapped.lines.map((line) => ({
        position: line.position,
        slug: line.ingredient_slug,
        rawText: line.raw_text,
        amount: line.amount,
        unit: line.unit,
      })),
    });
    if (seenHashes.has(contentHash)) {
      reject(rejected, ref, title, ['duplicate_hash']);
      continue;
    }
    if (isNearDuplicate(title, slugs, acceptedDup)) {
      reject(rejected, ref, title, ['near_duplicate']);
      continue;
    }
    seenHashes.add(contentHash);
    acceptedDup.push({ title, slugs });
    accepted.push({
      sourceRef: ref,
      title,
      cuisine: parseCuisine(value.cuisine),
      mealTypes,
      servings,
      totalMinutes,
      steps,
      contentHash,
      rating,
      ratingCount,
      extraAllergens: mapped.extraAllergenGroups,
      lines: mapped.lines,
    });
  }

  return { accepted, rejected, unrecognized: topUnrecognized(counts) };
}

function topUnrecognized(counts: Map<string, number>): Array<{ text: string; count: number }> {
  return [...counts.entries()]
    .map(([text, count]) => ({ text, count }))
    .sort((left, right) => right.count - left.count || (left.text < right.text ? -1 : left.text > right.text ? 1 : 0))
    .slice(0, 50);
}

export function buildSeedReport(accepted: readonly AcceptedSeed[], rejected: readonly RejectedSeed[]) {
  const cuisine: Record<string, number> = {};
  const mealTypes: Record<string, number> = {};
  for (const recipe of accepted) {
    const cuisineKey = recipe.cuisine ?? '(unset)';
    cuisine[cuisineKey] = (cuisine[cuisineKey] ?? 0) + 1;
    if (recipe.mealTypes.length === 0) mealTypes['(none)'] = (mealTypes['(none)'] ?? 0) + 1;
    else for (const meal of recipe.mealTypes) mealTypes[meal] = (mealTypes[meal] ?? 0) + 1;
  }
  const byReason: Record<string, number> = {};
  let nearDuplicates = 0;
  let hashDuplicates = 0;
  for (const recipe of rejected) {
    if (recipe.reasons.includes('near_duplicate')) nearDuplicates += 1;
    if (recipe.reasons.includes('duplicate_hash')) hashDuplicates += 1;
    for (const reason of recipe.reasons) byReason[reason] = (byReason[reason] ?? 0) + 1;
  }
  return {
    accepted: accepted.length,
    rejected: rejected.length,
    nearDuplicates,
    hashDuplicates,
    cuisine,
    mealTypes,
    byReason,
  };
}
