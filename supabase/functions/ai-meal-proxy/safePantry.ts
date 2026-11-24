/**
 * Removes pantry foods the user cannot eat before they are shown to the model.
 * A restriction label maps to a group only by an exact normalized name or synonym.
 * Pantry text then matches on a letter boundary with the endings in inflectedTerm,
 * so `egg` misses eggplant, `nut` misses coconut, and `butter` misses butternut.
 * Foods that also belong to a second group live in DERIVED_ALLERGEN_TERMS,
 * not in that other group's synonym list.
 */

export const ALLERGEN_KEYWORDS: Record<string, string[]> = {
  peanuts: ['peanut', 'peanuts', 'groundnut', 'фъстък', 'фъстъци'],
  'tree nuts': [
    'tree nuts',
    'nut',
    'nuts',
    'almond',
    'almonds',
    'walnut',
    'walnuts',
    'cashew',
    'cashews',
    'hazelnut',
    'hazelnuts',
    'pistachio',
    'pecan',
    'macadamia',
    'орех',
    'орехи',
    'бадем',
    'бадеми',
    'кестен',
    'лешник',
    'лешници',
    'шамфъстък',
    'фисташ',
    'фисташки',
    'ядки',
    'ядка',
    'ореха',
    'орехът',
  ],
  gluten: [
    'gluten',
    'wheat',
    'flour',
    'bread',
    'pasta',
    'barley',
    'rye',
    'semolina',
    'bulgur',
    'couscous',
    'spelt',
    'breadcrumb',
    'panko',
    'spaghetti',
    'macaroni',
    'глютен',
    'глутен',
    'пшеница',
    'пшенично',
    'брашно',
    'хляб',
    'хляба',
    'хлябът',
    'кускус',
    'галета',
    'макарони',
    'спагети',
  ],
  dairy: [
    'dairy',
    'milk',
    'cheese',
    'butter',
    'cream',
    'yogurt',
    'yoghurt',
    'whey',
    'lactose',
    'parmesan',
    'mozzarella',
    'feta',
    'ricotta',
    'cheddar',
    'paneer',
    'ghee',
    'buttermilk',
    'mascarpone',
    'halloumi',
    'kefir',
    'casein',
    'caseinate',
    'gouda',
    'brie',
    'camembert',
    'gruyere',
    'creme fraiche',
    'мляко',
    'млечен',
    'млечни',
    'сирене',
    'кашкавал',
    'извара',
    'масло',
    'сметана',
    'кисело мляко',
    'йогурт',
    'кефир',
    'маскарпоне',
    'халуми',
    'казеин',
  ],
  eggs: ['egg', 'eggs', 'eggwhite', 'egg white', 'яйце', 'яйца', 'яйцето', 'яйцата', 'жълтък', 'белтък'],
  fish: [
    'fish',
    'salmon',
    'tuna',
    'cod',
    'trout',
    'sardine',
    'anchovy',
    'haddock',
    'mackerel',
    'herring',
    'tilapia',
    'halibut',
    'риба',
    'рибата',
    'риби',
    'сьомга',
    'тон',
    'скумрия',
    'треска',
    'пъстърва',
    'аншоа',
  ],
  shellfish: [
    'shellfish',
    'shrimp',
    'prawn',
    'crab',
    'lobster',
    'mussel',
    'clam',
    'oyster',
    'scallop',
    'crayfish',
    'скарид',
    'скариди',
    'рак',
    'раци',
    'миди',
    'мидите',
    'раците',
    'стриди',
    'омар',
  ],
  soy: ['soy', 'soya', 'soybean', 'tofu', 'tempeh', 'edamame', 'соев', 'соя', 'тофу'],
  sesame: ['sesame', 'tahini', 'сусам', 'тахини'],
  celery: ['celery', 'celeriac', 'целина'],
  mustard: ['mustard', 'горчица'],
  sulfites: ['sulfite', 'sulphite', 'sulfites', 'sulphites', 'сулфит'],
  lupin: ['lupin', 'lupine', 'лупин'],
  molluscs: ['squid', 'octopus', 'calamari', 'snail', 'пулп', 'октопод'],
};

/** Phrases that belong to a group without being synonyms of a different group. */
export const DERIVED_ALLERGEN_TERMS: Record<string, string[]> = {
  mayonnaise: ['eggs'],
  mayo: ['eggs'],
  worcestershire: ['fish'],
  'worcestershire sauce': ['fish'],
  'fish sauce': ['fish'],
  'soy sauce': ['soy', 'gluten'],
  'soya sauce': ['soy', 'gluten'],
  'sesame oil': ['sesame'],
  oat: ['gluten'],
  oatmeal: ['gluten'],
  овес: ['gluten'],
  овесен: ['gluten'],
  овесено: ['gluten'],
  noodle: ['gluten'],
  юфка: ['gluten'],
  tortilla: ['gluten'],
  cracker: ['gluten'],
  breaded: ['gluten'],
  pastry: ['gluten'],
  beer: ['gluten'],
  бира: ['gluten'],
  custard: ['dairy', 'eggs'],
};

const MIN_TERM_LENGTH = 3;

export const STRICT_PANTRY_GUARD =
  'Strict Pantry Mode: Every food ingredient must come from the provided safe pantry list. You may also use baseline staples (water, salt, black pepper, cooking oil) and the owned flavor list. Do not introduce any other external ingredient, sauce, or garnish.';

export type PantryInput = {
  name: string;
  category?: string;
  aliases?: string[];
};

export type SafePantryResult = {
  safe: PantryInput[];
  excluded: PantryInput[];
};

export type StoredRestrictionRow = {
  allergens?: readonly string[] | null;
  diet_tags?: readonly string[] | null;
};

export type BodyRestrictionInput = {
  allergens?: readonly string[] | null;
  diet?: readonly string[] | null;
};

export type LoadedRestrictions =
  | { ok: true; row: StoredRestrictionRow | null }
  | { ok: false };

export function normalizeRestrictionText(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .normalize('NFD')
    .replace(/\p{M}/gu, '');
}

export function normalizeRestrictionList(values: readonly string[]): string[] {
  return Array.from(
    new Set(values.map((value) => normalizeRestrictionText(value)).filter(Boolean)),
  ).sort();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const INFLECTION_MIN_LENGTH = 5;

/**
 * Terms of 5+ letters also match English plurals and Bulgarian plural and
 * definite-article endings. The endings are a fixed list, not any suffix, so
 * butter misses butternut and bread misses breadfruit. Shorter terms keep one
 * optional s, so egg misses eggplant and тон misses тонове.
 */
function inflectedTerm(needle: string): string {
  const escaped = escapeRegExp(needle);
  if (needle.length < INFLECTION_MIN_LENGTH) return `${escaped}s?`;
  if (/\p{Script=Cyrillic}$/u.test(needle)) return `${escaped}(?:ите|та|то|те|ът|ят|а|я|и)?`;
  if (needle.endsWith('y')) return `(?:${escaped}s?|${escapeRegExp(needle.slice(0, -1))}ies)`;
  return `${escaped}(?:es|s)?`;
}

/** Bulgarian calls oat flakes and seeds "ядки"; keep the head word and drop the nut word. */
const SEED_KERNEL_PHRASE =
  /(?<![\p{L}\p{N}])(овесени|слънчогледови|тиквени|ленени)\s+ядк(?:ите|и|а)(?![\p{L}\p{N}])/gu;

function hideSeedKernels(text: string): string {
  return text.replace(SEED_KERNEL_PHRASE, '$1');
}

/** Case-insensitive match on a letter/number boundary, with the endings in inflectedTerm. */
export function textContainsRestrictionTerm(text: string, term: string): boolean {
  const haystack = normalizeRestrictionText(text);
  const needle = normalizeRestrictionText(term);
  if (!haystack || !needle) return false;
  if (needle.length < MIN_TERM_LENGTH) {
    return haystack === needle || haystack.split(/\s+/).includes(needle);
  }
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${inflectedTerm(needle)}(?![\\p{L}\\p{N}])`, 'u');
  return pattern.test(hideSeedKernels(haystack));
}

export function findCanonicalGroup(term: string): string | null {
  const norm = normalizeRestrictionText(term);
  if (!norm) return null;
  for (const [group, synonyms] of Object.entries(ALLERGEN_KEYWORDS)) {
    if (norm === normalizeRestrictionText(group)) return group;
    for (const synonym of synonyms) {
      if (norm === normalizeRestrictionText(synonym)) return group;
    }
  }
  return null;
}

export function canonicalGroupsFor(restrictions: readonly string[]): Set<string> {
  const groups = new Set<string>();
  for (const restriction of restrictions) {
    const group = findCanonicalGroup(restriction);
    if (group) groups.add(group);
  }
  return groups;
}

export function expandRestrictionTerms(restriction: string): string[] {
  const norm = normalizeRestrictionText(restriction);
  if (!norm) return [];
  const terms = new Set<string>([norm]);
  const group = findCanonicalGroup(norm);
  if (group) {
    terms.add(group);
    for (const synonym of ALLERGEN_KEYWORDS[group]) {
      const normalized = normalizeRestrictionText(synonym);
      if (normalized) terms.add(normalized);
    }
  }
  return Array.from(terms).filter((term) => term.length >= MIN_TERM_LENGTH || term.length === norm.length);
}

export function textMatchesRestriction(text: string, restriction: string): boolean {
  if (expandRestrictionTerms(restriction).some((term) => textContainsRestrictionTerm(text, term))) {
    return true;
  }
  const group = findCanonicalGroup(restriction);
  if (!group) return false;
  return Object.entries(DERIVED_ALLERGEN_TERMS).some(
    ([phrase, groups]) => groups.includes(group) && textContainsRestrictionTerm(text, phrase),
  );
}

function pantryFields(item: PantryInput): string[] {
  return [item.name, item.category ?? '', ...(item.aliases ?? [])].filter((field) => field.trim().length > 0);
}

export function pantryItemIsRestricted(item: PantryInput, restrictions: readonly string[]): boolean {
  const fields = pantryFields(item);
  if (fields.length === 0) return false;
  return restrictions.some((restriction) => fields.some((field) => textMatchesRestriction(field, restriction)));
}

export function filterSafePantry(items: readonly PantryInput[], restrictions: readonly string[]): SafePantryResult {
  const terms = normalizeRestrictionList(restrictions);
  if (terms.length === 0) return { safe: [...items], excluded: [] };
  const safe: PantryInput[] = [];
  const excluded: PantryInput[] = [];
  for (const item of items) {
    if (pantryItemIsRestricted(item, terms)) excluded.push(item);
    else safe.push(item);
  }
  return { safe, excluded };
}

export function findAllergenViolations(ingredients: readonly string[], restrictions: readonly string[]): string[] {
  if (restrictions.length === 0 || ingredients.length === 0) return [];
  const uniqueRestrictions = Array.from(
    new Set(restrictions.map((restriction) => restriction.trim()).filter(Boolean)),
  );
  const violations: string[] = [];
  for (const rawIngredient of ingredients) {
    if (!rawIngredient.trim()) continue;
    for (const restriction of uniqueRestrictions) {
      if (textMatchesRestriction(rawIngredient, restriction)) {
        violations.push(`${restriction} → ${rawIngredient}`);
        break;
      }
    }
  }
  return violations;
}

const MAX_PANTRY_ITEMS = 200;
const MAX_PANTRY_NAME_LENGTH = 80;
const MAX_PANTRY_ALIASES = 5;
const MAX_PANTRY_ALIAS_LENGTH = 40;

export const REQUEST_STRING_LIMIT = { maxItems: 40, maxLength: 40 } as const;

export class PayloadTooLargeError extends Error {
  constructor() {
    super('payload_too_large');
    this.name = 'PayloadTooLargeError';
  }
}

/** null rejects the list. Callers must not keep a prefix. */
export function boundedRequestStrings(
  values: unknown,
  limit: { maxItems: number; maxLength: number } = REQUEST_STRING_LIMIT,
): string[] | null {
  if (!Array.isArray(values)) return [];
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const value of values) {
    if (typeof value !== 'string') continue;
    const trimmed = value.trim();
    if (!trimmed) continue;
    if (trimmed.length > limit.maxLength) return null;
    if (seen.has(trimmed)) continue;
    if (unique.length >= limit.maxItems) return null;
    seen.add(trimmed);
    unique.push(trimmed);
  }
  return unique.sort();
}

/** Body and family-profile exclusions, bounded like the other request lists. */
export function requestExcludedIngredients(bodyValue: unknown, extraValue: unknown): string[] {
  const merged: string[] = [];
  for (const value of [bodyValue, extraValue]) {
    const bounded = boundedRequestStrings(value);
    if (bounded === null) throw new PayloadTooLargeError();
    merged.push(...bounded);
  }
  return normalizeRestrictionList(merged);
}

function parsePantryEntry(entry: unknown): PantryInput | null | 'over' {
  if (typeof entry === 'string') {
    const name = entry.trim();
    if (!name) return null;
    if (name.length > MAX_PANTRY_NAME_LENGTH) return 'over';
    return { name };
  }
  if (!entry || typeof entry !== 'object') return null;
  const record = entry as Record<string, unknown>;
  if (typeof record.name !== 'string') return null;
  const name = record.name.trim();
  if (!name) return null;
  if (name.length > MAX_PANTRY_NAME_LENGTH) return 'over';
  const category = typeof record.category === 'string' ? record.category.trim() : '';
  const aliases: string[] = [];
  if (Array.isArray(record.aliases)) {
    for (const alias of record.aliases) {
      if (typeof alias !== 'string') continue;
      const trimmed = alias.trim();
      if (!trimmed) continue;
      if (trimmed.length > MAX_PANTRY_ALIAS_LENGTH || aliases.length >= MAX_PANTRY_ALIASES) return 'over';
      aliases.push(trimmed);
    }
  }
  return {
    name,
    ...(category ? { category } : {}),
    ...(aliases.length > 0 ? { aliases } : {}),
  };
}

/** null means the pantry is over the cap. The first 200 items are not returned. */
export function parsePantryIngredients(value: unknown): PantryInput[] | null {
  if (!Array.isArray(value)) return [];
  const items: PantryInput[] = [];
  for (const entry of value) {
    const item = parsePantryEntry(entry);
    if (item === 'over') return null;
    if (!item) continue;
    // A later item can be the allergen. Dropping it and keeping 200 would skip the filter.
    if (items.length >= MAX_PANTRY_ITEMS) return null;
    items.push(item);
  }
  return items;
}

export function restrictNameList(names: readonly string[], restrictions: readonly string[]): string[] {
  return filterSafePantry(
    names.map((name) => ({ name })),
    restrictions,
  ).safe.map((item) => item.name);
}

function unionRestrictionValues(...sources: (readonly string[] | null | undefined)[]): string[] {
  const seen = new Set<string>();
  const merged: string[] = [];
  for (const source of sources) {
    if (!source) continue;
    for (const value of source) {
      if (typeof value !== 'string') continue;
      const trimmed = value.trim();
      if (!trimmed) continue;
      const key = trimmed.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(trimmed);
    }
  }
  return merged;
}

/** Body values cannot drop allergens or diet tags stored on the preferences row. */
export function mergeStoredRestrictions(
  body: BodyRestrictionInput,
  loaded: LoadedRestrictions,
): { allergens: string[]; diet: string[] } {
  if (!loaded.ok) throw new Error('PREFERENCES_UNAVAILABLE');
  return {
    allergens: unionRestrictionValues(body.allergens, loaded.row?.allergens),
    diet: unionRestrictionValues(body.diet, loaded.row?.diet_tags),
  };
}

export function dietarySafetyDirective(terms: readonly string[]): string {
  return (
    'CRITICAL DIETARY SAFETY DIRECTIVE:\n' +
    `The user strictly avoids / is allergic to: ${terms.join(', ')}.\n` +
    'Under NO circumstances should you suggest, include, or substitute any of these forbidden items or their derivatives, even as common staples, garnishes, stocks, or cooking oils.'
  );
}

export function pantrySafetyPrompt(pantryMode: string, avoidanceTerms: readonly string[]): string {
  const parts: string[] = [];
  if (avoidanceTerms.length > 0) parts.push(dietarySafetyDirective(avoidanceTerms));
  if (pantryMode === 'pantry_only') parts.push(STRICT_PANTRY_GUARD);
  return parts.join('\n');
}
