import { ALLERGEN_KEYWORDS, textContainsRestrictionTerm } from '../../ai-meal-proxy/safePantry.ts';

import { massGrams, toMetric } from './units.ts';
import {
  ALLERGEN_GROUPS,
  type AllergenGroup,
  type IngredientAliasRow,
  type IngredientRole,
  type IngredientRow,
  type IngredientSlug,
  type MappingMethod,
  type RecipeIngredientInsert,
} from './recipePool.types.ts';

export { toMetric } from './units.ts';

export type IngredientInput =
  | { kind: 'raw'; text: string }
  | { kind: 'structured'; name: string; amount: number; unit: string; notes: string | null };

export type ParsedQuantity = { kind: 'exact'; value: number } | { kind: 'range'; min: number; max: number };

export type UsUnit =
  | 'cup'
  | 'tbsp'
  | 'tsp'
  | 'fl_oz'
  | 'oz'
  | 'lb'
  | 'pint'
  | 'quart'
  | 'gallon'
  | 'stick'
  | 'can'
  | 'clove'
  | 'pinch'
  | 'dash'
  | 'g'
  | 'kg'
  | 'ml'
  | 'l'
  | 'piece';

export interface ParsedIngredientLine {
  raw: string;
  quantity: ParsedQuantity | null;
  unit: UsUnit | null;
  canSizeOz: number | null;
  sizeModifier: 'small' | 'medium' | 'large' | null;
  preparation: string[];
  foodCore: string;
  isOptional: boolean;
  isToTaste: boolean;
  parseConfidence: number;
}

export interface ResolveResult {
  slug: IngredientSlug | null;
  method: MappingMethod;
  resolveConfidence: number;
}

export interface AliasIndex {
  exact(key: string, locale: string): IngredientAliasRow | undefined;
  fuzzy(key: string, limit: number): ReadonlyArray<{ row: IngredientAliasRow; similarity: number }>;
}

export interface IngredientCatalog {
  get(slug: IngredientSlug): IngredientRow | undefined;
}

export interface MapperDeps {
  aliases: AliasIndex;
  catalog: IngredientCatalog;
  locale: string;
  textAllergenScan: (text: string) => AllergenGroup[];
  /** Equal fuzzy scores only. Callers inject it so resolution stays deterministic. */
  rng: () => number;
}

export interface MappedLineDraft {
  line: ParsedIngredientLine;
  slug: IngredientSlug | null;
  method: MappingMethod;
  resolveConfidence: number;
}

export type MappingBlocker =
  | { kind: 'unmapped'; position: number }
  | { kind: 'low_confidence'; position: number; confidence: number }
  | { kind: 'fuzzy_match'; position: number }
  | { kind: 'allergen_mismatch'; position: number; groups: AllergenGroup[] };

export interface RecipeMappingReport {
  lines: RecipeIngredientInsert[];
  recipeConfidence: number;
  publicEligible: boolean;
  blockers: MappingBlocker[];
  extraAllergenGroups: AllergenGroup[];
}

/** Lowercase unit words. `T` and `t` are matched apart from this table. */
export const UNIT_LOOKUP: Readonly<Record<string, UsUnit>> = {
  cup: 'cup',
  tablespoon: 'tbsp',
  tbsp: 'tbsp',
  tbs: 'tbsp',
  teaspoon: 'tsp',
  tsp: 'tsp',
  'fl oz': 'fl_oz',
  floz: 'fl_oz',
  'fluid ounce': 'fl_oz',
  oz: 'oz',
  ounce: 'oz',
  lb: 'lb',
  pound: 'lb',
  pint: 'pint',
  quart: 'quart',
  gallon: 'gallon',
  stick: 'stick',
  can: 'can',
  clove: 'clove',
  pinch: 'pinch',
  dash: 'dash',
  // Count words are piece units. Left in the name, "1 block tofu" is only a head-noun hit at 0.8.
  block: 'piece',
  stalk: 'piece',
  rib: 'piece',
  head: 'piece',
  bunch: 'piece',
  bunches: 'piece',
  sprig: 'piece',
  sheet: 'piece',
  slice: 'piece',
  g: 'g',
  gram: 'g',
  kg: 'kg',
  kilogram: 'kg',
  ml: 'ml',
  milliliter: 'ml',
  millilitre: 'ml',
  l: 'l',
  liter: 'l',
  litre: 'l',
  piece: 'piece',
  count: 'piece',
};

export const PREPARATION_PHRASES = [
  'freshly ground',
  'finely chopped',
  'coarsely ground',
  'thinly sliced',
  'room temperature',
  'boneless',
  'skinless',
  'diced',
  'minced',
  'chopped',
  'fresh',
  'packed',
  'softened',
  'divided',
  'sliced',
  'grated',
  'crushed',
  'ground',
  'melted',
  'beaten',
  'peeled',
  'seeded',
  'trimmed',
  'rinsed',
  'drained',
  'shredded',
  'julienned',
  'toasted',
  'halved',
  'quartered',
  'cubed',
  'thawed',
  'unsalted',
  'unsweetened',
  'sifted',
  'whipped',
  'crumbled',
] as const;

interface AmbiguityRule {
  token: string;
  slug: string;
  confidence: number;
  units: readonly UsUnit[];
  words: readonly string[];
}

/** First match wins. Spice signals are listed before produce signals. */
export const AMBIGUITY_RULES: readonly AmbiguityRule[] = [
  {
    token: 'pepper',
    slug: 'black_pepper',
    confidence: 0.9,
    units: ['tsp', 'pinch', 'dash'],
    words: ['ground', 'black', 'white', 'flakes', 'cracked'],
  },
  {
    token: 'pepper',
    slug: 'bell_pepper',
    confidence: 0.9,
    units: ['piece'],
    words: ['bell', 'red', 'green', 'yellow', 'orange'],
  },
];

const UNCOUNTABLE = new Set(['asparagus', 'hummus', 'molasses']);
const FRACTIONS: Readonly<Record<string, string>> = {
  '½': '1/2',
  '⅓': '1/3',
  '⅔': '2/3',
  '¼': '1/4',
  '¾': '3/4',
  '⅕': '1/5',
  '⅖': '2/5',
  '⅗': '3/5',
  '⅘': '4/5',
  '⅙': '1/6',
  '⅚': '5/6',
  '⅛': '1/8',
  '⅜': '3/8',
  '⅝': '5/8',
  '⅞': '7/8',
};

const UNMAPPED: ResolveResult = { slug: null, method: 'unmapped', resolveConfidence: 0 };

/** Plant compounds are not dairy or wheat flour. The dictionary owns their allergens. */
const PLANT_COMPOUND_HEAD =
  /(?<![\p{L}\p{N}])(peanut|almond|coconut|cashew|oat|soy|rice|cocoa|shea|apple)\s+(?:butter|milk|flour|cream|cheese|yogurt|yoghurt)s?(?![\p{L}\p{N}])/giu;

function hidePlantCompoundHeads(text: string): string {
  return text.replace(PLANT_COMPOUND_HEAD, '$1');
}

export function textAllergenScan(text: string): AllergenGroup[] {
  const scanned = hidePlantCompoundHeads(text);
  const found: AllergenGroup[] = [];
  for (const group of ALLERGEN_GROUPS) {
    const label = group === 'tree_nuts' ? 'tree nuts' : group;
    const synonyms = ALLERGEN_KEYWORDS[label];
    if (!synonyms) continue;
    const terms = [label, ...synonyms];
    if (terms.some((term) => textContainsRestrictionTerm(scanned, term))) found.push(group);
  }
  return found;
}

export function normalizeKey(value: string): string {
  const cleaned = value
    .normalize('NFKC')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/['’]/g, '')
    .replace(/[-_/]+/g, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.split(' ').filter(Boolean).map(singularize).join(' ');
}

export function parseIngredientLine(input: IngredientInput): ParsedIngredientLine {
  if (input.kind === 'structured') {
    if (!(input.amount > 0)) return parseRaw(`${input.name} to taste`);
    const head = [input.amount, input.unit.trim(), input.name.trim()]
      .filter((part) => String(part).trim() !== '')
      .join(' ');
    const notes = input.notes?.trim();
    return parseRaw(notes ? `${head}, ${notes}` : head);
  }
  return parseRaw(input.text);
}

export function resolveIngredient(line: ParsedIngredientLine, deps: MapperDeps): ResolveResult {
  const words = line.foodCore.split(' ').filter(Boolean);
  if (words.length === 0) return UNMAPPED;

  // Curated names keep a stripped preparation word: "fresh coriander", "ground ginger".
  const prepared = preparedAlias(line, deps);
  if (prepared) return prepared;

  const exact = acceptedAlias(deps.aliases.exact(line.foodCore, deps.locale), deps);
  if (exact) return hit(exact, 'exact', exact.confidence);

  // "and"/"or" is not a partial alias: dropping one side hides a food the allergen list may not name.
  if (words.includes('and') || words.includes('or')) return UNMAPPED;

  // Subphrases stop at 2 words, so the head noun stays on the hierarchy path.
  for (const phrase of shorterPhrases(words)) {
    const row = acceptedAlias(deps.aliases.exact(phrase, deps.locale), deps);
    if (row) return hit(row, 'alias', 0.9 * row.confidence);
  }

  if (words.length >= 2) {
    const head = acceptedAlias(deps.aliases.exact(words[words.length - 1], deps.locale), deps);
    // The matched node is the result. parent_slug and family_slug are not substituted.
    if (head) return hit(head, 'hierarchy', 0.8);
  }

  const ambiguous = resolveAmbiguity(line, words, deps);
  if (ambiguous) return ambiguous;

  const hits = deps.aliases.fuzzy(line.foodCore, 5).filter((candidate) => {
    return candidate.similarity >= 0.55 && deps.catalog.get(candidate.row.ingredient_slug) != null;
  });
  if (hits.length === 0) return UNMAPPED;

  let best = hits[0];
  for (let index = 1; index < hits.length; index += 1) {
    const candidate = hits[index];
    if (candidate.similarity > best.similarity + 1e-9) {
      best = candidate;
      continue;
    }
    if (Math.abs(candidate.similarity - best.similarity) <= 1e-9 && deps.rng() >= 0.5) best = candidate;
  }
  return hit(best.row, 'fuzzy', Math.min(0.75, best.similarity * 0.8));
}

export function assignRoles(
  lines: ReadonlyArray<MappedLineDraft>,
  catalog: IngredientCatalog,
): IngredientRole[] {
  const rows = lines.map((line) => (line.slug ? catalog.get(line.slug) : undefined));
  const masses = lines.map((line, index) => (line.slug ? massGrams(line.line, rows[index]) : 0));
  const roles: IngredientRole[] = rows.map((row) => row?.default_role ?? 'secondary');

  for (let index = 0; index < lines.length; index += 1) {
    if (!lines[index].slug) roles[index] = 'secondary';
    else if (lines[index].line.isOptional && roles[index] === 'core') roles[index] = 'secondary';
  }

  let nonStaple = 0;
  for (let index = 0; index < lines.length; index += 1) {
    if (!lines[index].slug || roles[index] === 'staple') continue;
    nonStaple += masses[index];
  }

  for (let index = 0; index < lines.length; index += 1) {
    if (!lines[index].slug || lines[index].line.isOptional || roles[index] !== 'aromatic') continue;
    if (nonStaple > 0 && masses[index] / nonStaple > 0.25) roles[index] = 'core';
  }

  const pool: number[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    if (!lines[index].slug || lines[index].line.isOptional) continue;
    const role = roles[index];
    if (role === 'staple' || role === 'spice' || role === 'aromatic') continue;
    pool.push(index);
  }

  let poolMass = 0;
  for (const index of pool) poolMass += masses[index];

  // Default cores and aromatics over 25% stay core. The cap of 4 only limits other foods.
  const selected: number[] = [];
  const remaining = new Set(pool);
  for (const index of pool) {
    if (roles[index] !== 'core') continue;
    selected.push(index);
    remaining.delete(index);
  }

  while (selected.length < 4 && remaining.size > 0) {
    const covered = selected.reduce((sum, index) => sum + masses[index], 0);
    if (selected.length >= 1 && (poolMass <= 0 || covered / poolMass >= 0.6)) break;
    let best = -1;
    for (const index of remaining) {
      if (best < 0 || masses[index] > masses[best]) best = index;
    }
    selected.push(best);
    remaining.delete(best);
  }

  const chosen = new Set(selected);
  for (const index of pool) roles[index] = chosen.has(index) ? 'core' : 'secondary';
  return roles;
}

export function mapRecipeIngredients(
  inputs: ReadonlyArray<IngredientInput>,
  deps: MapperDeps,
): RecipeMappingReport {
  const drafts: MappedLineDraft[] = inputs.map((input) => {
    const line = parseIngredientLine(input);
    const resolved = resolveIngredient(line, deps);
    return {
      line,
      slug: resolved.slug,
      method: resolved.method,
      resolveConfidence: resolved.resolveConfidence,
    };
  });
  const roles = assignRoles(drafts, deps.catalog);
  const blockers: MappingBlocker[] = [];
  const extras: AllergenGroup[] = [];
  const lines: RecipeIngredientInsert[] = drafts.map((draft, position) => {
    const ingredient = draft.slug ? deps.catalog.get(draft.slug) : undefined;
    // A to-taste row must store null amount and unit to satisfy recipe_ingredients.
    const metric = draft.line.isToTaste
      ? { amount: null, unit: null, hint: null }
      : toMetric(draft.line, ingredient);
    const confidence = round2(draft.resolveConfidence * confidenceFactor(draft.line, roles[position]));
    const scanned = deps.textAllergenScan(draft.line.raw);
    const missing =
      draft.slug && ingredient
        ? scanned.filter((group) => !ingredient.allergen_groups.includes(group))
        : [];
    extras.push(...missing);

    if (draft.method === 'unmapped' || draft.slug == null) {
      blockers.push({ kind: 'unmapped', position });
    } else if (draft.method === 'fuzzy') {
      blockers.push({ kind: 'fuzzy_match', position });
    } else if (confidence < confidenceFloor(roles[position])) {
      blockers.push({ kind: 'low_confidence', position, confidence });
    }
    if (missing.length > 0) blockers.push({ kind: 'allergen_mismatch', position, groups: missing });

    const display = ingredient?.display_name ?? titleCase(draft.line.foodCore || draft.line.raw);
    return {
      position,
      raw_text: clip(draft.line.raw || 'unknown', 200),
      display_name: clip(display.trim() || 'Unknown', 80),
      ingredient_slug: draft.slug,
      role: roles[position],
      amount: metric.amount,
      unit: metric.unit,
      is_to_taste: draft.line.isToTaste,
      is_optional: draft.line.isOptional,
      preparation: joinPreparation(draft.line.preparation),
      us_display_hint: metric.hint,
      mapping_method: draft.method,
      mapping_confidence: confidence,
    };
  });

  const confidenceValues = lines.map((line) => line.mapping_confidence);
  return {
    lines,
    recipeConfidence: confidenceValues.length === 0 ? 0 : Math.min(...confidenceValues),
    publicEligible: lines.length > 0 && blockers.length === 0,
    blockers,
    extraAllergenGroups: byAllergenOrder(extras),
  };
}

function parseRaw(text: string): ParsedIngredientLine {
  const raw = s0Clean(text);
  const tails = s1Tails(raw);
  const flags = { isOptional: tails.isOptional, isToTaste: tails.isToTaste };
  const leading = parseLeading(tails.head);
  const unit = takeUnit(leading.rest);
  const food = unit.rest.replace(/^(?:(?:of|the)\s+)+/i, '').trim();
  if ((unit.unit === 'pinch' || unit.unit === 'dash') && (!leading.quantity || leading.fromArticle)) {
    flags.isToTaste = true;
  }
  let parsedUnit = unit.unit;
  if (!parsedUnit && leading.quantity && !flags.isToTaste) parsedUnit = 'piece';

  const described = extractDescriptors(food);
  const preparation = unique([
    ...described.preparation,
    ...tails.notes.flatMap(notePhrases),
    ...tails.tail.flatMap(notePhrases),
  ]);
  const foodCore = normalizeKey(described.food);
  return {
    raw,
    quantity: leading.quantity,
    unit: parsedUnit,
    canSizeOz: tails.canSizeOz,
    sizeModifier: described.sizeModifier,
    preparation,
    foodCore,
    isOptional: flags.isOptional,
    isToTaste: flags.isToTaste,
    parseConfidence: scoreParse(leading.quantity, parsedUnit, flags.isToTaste),
  };
}

function s0Clean(input: string): string {
  let text = input.replace(/[½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞]/g, (symbol) => FRACTIONS[symbol] ?? symbol);
  text = text.normalize('NFKC').replace(/\u2044/g, '/');
  text = text.replace(/^(?:(?:[•·∙‣⁃*\-–—]|\d+[.)])\s+)+/, '');
  return text.replace(/\s+/g, ' ').trim().slice(0, 200);
}

function s1Tails(text: string): {
  head: string;
  tail: string[];
  notes: string[];
  canSizeOz: number | null;
  isOptional: boolean;
  isToTaste: boolean;
} {
  const notes: string[] = [];
  let canSizeOz: number | null = null;
  const withoutParens = text.replace(/\(([^)]*)\)/g, (_match, inner: string) => {
    const ounces = canOunces(inner);
    if (ounces != null && canSizeOz == null) canSizeOz = ounces;
    else if (inner.trim()) notes.push(inner.trim());
    return ' ';
  });
  const flags = { isOptional: false, isToTaste: false };
  const cleanedNotes = notes.map((note) => absorbFlags(note, flags)).filter(Boolean);
  const body = absorbFlags(withoutParens, flags);
  const parts = body
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  return {
    head: parts[0] ?? '',
    tail: parts.slice(1),
    notes: cleanedNotes,
    canSizeOz,
    isOptional: flags.isOptional,
    isToTaste: flags.isToTaste,
  };
}

function absorbFlags(text: string, flags: { isOptional: boolean; isToTaste: boolean }): string {
  if (/\bfor garnish\b/i.test(text) || /\boptional\b/i.test(text)) flags.isOptional = true;
  if (/\bto taste\b/i.test(text) || /\bas needed\b/i.test(text)) flags.isToTaste = true;
  return text
    .replace(/\bfor garnish\b/gi, ' ')
    .replace(/\boptional\b/gi, ' ')
    .replace(/\bto taste\b/gi, ' ')
    .replace(/\bas needed\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function canOunces(inner: string): number | null {
  const match = inner.match(/(\d+(?:\.\d+)?)\s*-?\s*(?:oz|ounce|ounces)\b/i);
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isFinite(value) && value > 0 ? value : null;
}

function parseLeading(text: string): { quantity: ParsedQuantity | null; fromArticle: boolean; rest: string } {
  const mixed = text.match(/^(\d+)\s+(\d+)\s*\/\s*(\d+)\b/);
  if (mixed && Number(mixed[3]) !== 0) {
    const value = Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]);
    return { quantity: { kind: 'exact', value }, fromArticle: false, rest: text.slice(mixed[0].length).trim() };
  }
  const fraction = text.match(/^(\d+)\s*\/\s*(\d+)\b/);
  if (fraction && Number(fraction[2]) !== 0) {
    return {
      quantity: { kind: 'exact', value: Number(fraction[1]) / Number(fraction[2]) },
      fromArticle: false,
      rest: text.slice(fraction[0].length).trim(),
    };
  }
  const range = text.match(/^(\d+(?:\.\d+)?)\s*[-–—]\s*(\d+(?:\.\d+)?)\b/);
  if (range) {
    const left = Number(range[1]);
    const right = Number(range[2]);
    return {
      quantity: { kind: 'range', min: Math.min(left, right), max: Math.max(left, right) },
      fromArticle: false,
      rest: text.slice(range[0].length).trim(),
    };
  }
  const decimal = text.match(/^(\d+(?:\.\d+)?)\b/);
  if (decimal) {
    return {
      quantity: { kind: 'exact', value: Number(decimal[1]) },
      fromArticle: false,
      rest: text.slice(decimal[0].length).trim(),
    };
  }
  const article = text.match(/^(?:a|an)\b/i);
  if (article) {
    return { quantity: { kind: 'exact', value: 1 }, fromArticle: true, rest: text.slice(article[0].length).trim() };
  }
  return { quantity: null, fromArticle: false, rest: text };
}

function lookupUnitWord(key: string): UsUnit | null {
  const direct = UNIT_LOOKUP[key];
  if (direct) return direct;
  if (key.length > 2 && key.endsWith('s')) return UNIT_LOOKUP[key.slice(0, -1)] ?? null;
  return null;
}

function unitFromToken(token: string): UsUnit | null {
  const stripped = token.replace(/\./g, '');
  if (stripped === 'T') return 'tbsp';
  if (stripped === 't') return 'tsp';
  return lookupUnitWord(stripped.toLowerCase());
}

function takeUnit(text: string): { unit: UsUnit | null; rest: string } {
  const tokens = text.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return { unit: null, rest: '' };
  if (tokens.length >= 2) {
    const phrase = `${tokens[0].replace(/\./g, '')} ${tokens[1].replace(/\./g, '')}`.toLowerCase();
    const two = lookupUnitWord(phrase);
    if (two) return { unit: two, rest: tokens.slice(2).join(' ') };
  }
  const one = unitFromToken(tokens[0]);
  if (one) return { unit: one, rest: tokens.slice(1).join(' ') };
  return { unit: null, rest: text };
}

function extractDescriptors(text: string): {
  preparation: string[];
  sizeModifier: 'small' | 'medium' | 'large' | null;
  food: string;
} {
  const occupied: Array<{ start: number; end: number }> = [];
  const preparation: Array<{ start: number; phrase: string }> = [];
  const phrases = [...PREPARATION_PHRASES].sort((a, b) => b.length - a.length);
  for (const phrase of phrases) {
    const body = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+');
    const re = new RegExp(`\\b${body}\\b`, 'gi');
    for (const match of text.matchAll(re)) {
      const start = match.index ?? 0;
      const end = start + match[0].length;
      if (occupied.some((span) => start < span.end && end > span.start)) continue;
      occupied.push({ start, end });
      preparation.push({ start, phrase });
    }
  }

  let sizeModifier: 'small' | 'medium' | 'large' | null = null;
  for (const match of text.matchAll(/\b(small|medium|large)\b/gi)) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    if (occupied.some((span) => start < span.end && end > span.start)) continue;
    occupied.push({ start, end });
    const size = match[1].toLowerCase();
    if (!sizeModifier && (size === 'small' || size === 'medium' || size === 'large')) sizeModifier = size;
  }

  let food = text;
  for (const span of [...occupied].sort((a, b) => b.start - a.start)) {
    food = `${food.slice(0, span.start)} ${food.slice(span.end)}`;
  }
  preparation.sort((a, b) => a.start - b.start);
  return {
    preparation: preparation.map((hit) => hit.phrase),
    sizeModifier,
    food: food.replace(/\s+/g, ' ').trim(),
  };
}

function notePhrases(note: string): string[] {
  return note
    .split(/\band\b/i)
    .map((part) => part.trim().toLowerCase())
    .filter((part) => part !== '' && part !== 'optional');
}

function singularize(word: string): string {
  if (UNCOUNTABLE.has(word) || word.length <= 3) return word;
  if (word.endsWith('ies') && word.length > 4) return `${word.slice(0, -3)}y`;
  if (word.endsWith('oes')) return word.slice(0, -2);
  if (/(?:ches|shes|sses|xes|zes)$/.test(word)) return word.slice(0, -2);
  if (word.endsWith('s') && !word.endsWith('ss') && !word.endsWith('us') && !word.endsWith('is')) {
    return word.slice(0, -1);
  }
  return word;
}

function shorterPhrases(words: readonly string[]): string[] {
  const phrases: string[] = [];
  for (let size = words.length - 1; size >= 2; size -= 1) {
    for (let start = 0; start <= words.length - size; start += 1) {
      phrases.push(words.slice(start, start + size).join(' '));
    }
  }
  return phrases;
}

function preparedAlias(line: ParsedIngredientLine, deps: MapperDeps): ResolveResult | null {
  if (line.preparation.length === 0) return null;
  const key = normalizeKey(`${line.preparation.join(' ')} ${line.foodCore}`);
  if (key === line.foodCore) return null;
  const row = acceptedAlias(deps.aliases.exact(key, deps.locale), deps);
  return row ? hit(row, 'exact', row.confidence) : null;
}

function acceptedAlias(row: IngredientAliasRow | undefined, deps: MapperDeps): IngredientAliasRow | null {
  if (!row) return null;
  if (!deps.catalog.get(row.ingredient_slug)) return null;
  return row;
}

function hit(row: IngredientAliasRow, method: MappingMethod, confidence: number): ResolveResult {
  return { slug: row.ingredient_slug, method, resolveConfidence: confidence };
}

function resolveAmbiguity(
  line: ParsedIngredientLine,
  words: readonly string[],
  deps: MapperDeps,
): ResolveResult | null {
  for (const rule of AMBIGUITY_RULES) {
    if (!words.includes(rule.token)) continue;
    const signaled =
      (line.unit != null && rule.units.includes(line.unit)) ||
      words.some((word) => rule.words.includes(word)) ||
      line.preparation.some((step) => rule.words.some((word) => step.includes(word)));
    if (!signaled) continue;
    const slug = rule.slug as IngredientSlug;
    if (!deps.catalog.get(slug)) continue;
    return { slug, method: 'alias', resolveConfidence: rule.confidence };
  }
  return null;
}

function confidenceFactor(line: ParsedIngredientLine, role: IngredientRole): number {
  if (line.quantity && line.unit && !line.isToTaste) return 1;
  if (line.isToTaste && (role === 'staple' || role === 'spice')) return 0.9;
  if (role === 'core' && !line.quantity) return 0.7;
  if (line.isToTaste) return 0.9;
  if (!line.quantity) return 0.7;
  return 0.8;
}

function confidenceFloor(role: IngredientRole): number {
  return role === 'staple' || role === 'spice' ? 0.6 : 0.85;
}

/** mapping_confidence is numeric(3, 2). */
function round2(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  if (rounded < 0) return 0;
  if (rounded > 1) return 1;
  return rounded;
}

function scoreParse(quantity: ParsedQuantity | null, unit: UsUnit | null, isToTaste: boolean): number {
  if (quantity && unit && !isToTaste) return 1;
  if (isToTaste) return 0.9;
  if (!quantity) return 0.7;
  return 0.8;
}

function unique(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(key);
  }
  return out;
}

function joinPreparation(values: readonly string[]): string | null {
  if (values.length === 0) return null;
  const joined = values.join(', ');
  const clipped = joined.length <= 80 ? joined : joined.slice(0, 80).trim();
  return clipped || null;
}

function titleCase(value: string): string {
  return value.replace(/\p{L}+/gu, (word) => word.charAt(0).toUpperCase() + word.slice(1));
}

function clip(value: string, max: number): string {
  return value.length <= max ? value : value.slice(0, max);
}

function byAllergenOrder(groups: readonly AllergenGroup[]): AllergenGroup[] {
  const rank = new Map(ALLERGEN_GROUPS.map((group, index) => [group, index]));
  return [...new Set(groups)].sort((left, right) => (rank.get(left) ?? 99) - (rank.get(right) ?? 99));
}
