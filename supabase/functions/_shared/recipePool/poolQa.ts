import { findCulinaryViolations } from '../../ai-meal-proxy/recipeNormalize.ts';

import { textAllergenScan, type IngredientCatalog } from './ingredientMapper.ts';
import type { AllergenGroup, RecipeIngredientInsert } from './recipePool.types.ts';
import { isNearDuplicate } from './seedIngest.ts';

/** Same list and order as the recipe_pool_qa.reasons check. */
export const QA_REASONS = [
  'mapping_blocker',
  'core_count',
  'culinary_violation',
  'allergen_text_mismatch',
  'pii',
  'near_duplicate',
  'moderation_flagged',
  'moderation_unavailable',
] as const;

export type QaReason = (typeof QA_REASONS)[number];
export type ModerationVerdict = 'clean' | 'flagged' | 'unavailable';

export interface PoolQaInput {
  title: string;
  steps: readonly string[];
  /** Names as the AI wrote them; the steps refer to these. */
  ingredientNames: readonly string[];
  lines: readonly RecipeIngredientInsert[];
  publicEligible: boolean;
  extraAllergenGroups: readonly AllergenGroup[];
  catalog: IngredientCatalog;
  /** Probation and verified rows to compare against. */
  prior: readonly { title: string; slugs: readonly string[] }[];
  moderation: ModerationVerdict;
}

const EMAIL = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i;
const URL_TEXT = /\bhttps?:\/\/|\bwww\./i;
const HANDLE = /(?:^|\s)@[a-z0-9_]{2,}/i;
const PHONE = /\+?\d(?:[\s().-]*\d){6,}/;
const POSSESSIVE = /\b([A-Z][a-z]+)['’]s\b/g;
// AI bodies have no description, so names can only hide in title, steps and lines.
const DISH_POSSESSIVES = new Set(['shepherd', 'tso']);

export function poolQaReasons(input: PoolQaInput): QaReason[] {
  const found = new Set<QaReason>();
  if (!input.publicEligible) found.add('mapping_blocker');

  const cores = coreSlugs(input.lines);
  if (cores.size < 1 || cores.size > 6) found.add('core_count');

  const shape = { ingredients: input.ingredientNames.map((name) => ({ name })), steps: [...input.steps] };
  if (findCulinaryViolations(shape).length > 0) found.add('culinary_violation');

  if (uncoveredAllergens(input).length > 0) found.add('allergen_text_mismatch');

  const texts = [input.title, ...input.steps, ...input.lines.map((line) => line.raw_text)];
  if (texts.some(containsPii)) found.add('pii');

  if (isNearDuplicate(input.title, slugList(input.lines), input.prior)) found.add('near_duplicate');

  if (input.moderation === 'flagged') found.add('moderation_flagged');
  if (input.moderation === 'unavailable') found.add('moderation_unavailable');

  return QA_REASONS.filter((reason) => found.has(reason));
}

export function containsPii(text: string): boolean {
  if (EMAIL.test(text) || URL_TEXT.test(text) || HANDLE.test(text) || PHONE.test(text)) return true;
  for (const match of text.matchAll(POSSESSIVE)) {
    if (!DISH_POSSESSIVES.has(match[1].toLowerCase())) return true;
  }
  return false;
}

/** Groups the title or steps name that neither a mapped line nor the extras cover. */
function uncoveredAllergens(input: PoolQaInput): AllergenGroup[] {
  const covered = new Set<AllergenGroup>(input.extraAllergenGroups);
  for (const line of input.lines) {
    const row = line.ingredient_slug ? input.catalog.get(line.ingredient_slug) : undefined;
    if (row) for (const group of row.allergen_groups) covered.add(group);
  }
  const scanned = textAllergenScan([input.title, ...input.steps].join('\n'));
  return scanned.filter((group) => !covered.has(group));
}

function coreSlugs(lines: readonly RecipeIngredientInsert[]): Set<string> {
  const cores = new Set<string>();
  for (const line of lines) {
    if (line.role === 'core' && line.ingredient_slug) cores.add(line.ingredient_slug);
  }
  return cores;
}

function slugList(lines: readonly RecipeIngredientInsert[]): string[] {
  const slugs = new Set<string>();
  for (const line of lines) if (line.ingredient_slug) slugs.add(line.ingredient_slug);
  return [...slugs].sort();
}
