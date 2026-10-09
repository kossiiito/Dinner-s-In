/**
 * Removes pantry foods the user cannot eat before they are shown to the model.
 * Letter boundaries keep short allergen stems from hitting longer unrelated words
 * (`egg`/`eggplant`, `nut`/`coconut`) while still allowing a trailing plural s
 * (`cashew`/`cashews`).
 */

export const ALLERGEN_KEYWORDS: Record<string, string[]> = {
  peanuts: ['peanut', 'peanuts', 'groundnut', 'фъстък', 'фъстъци'],
  nuts: ['nut', 'nuts', 'almond', 'walnut', 'cashew', 'hazelnut', 'орех', 'орехи', 'бадем', 'лешник'],
  gluten: ['gluten', 'wheat', 'flour', 'bread', 'pasta', 'глютен', 'пшеница', 'брашно', 'хляб'],
  dairy: ['dairy', 'milk', 'cheese', 'butter', 'cream', 'yogurt', 'мляко', 'сирене', 'кашкавал', 'сметана'],
  eggs: ['egg', 'eggs', 'яйце', 'яйца'],
  fish: ['fish', 'salmon', 'tuna', 'cod', 'риба', 'сьомга', 'тон'],
  shellfish: ['shellfish', 'shrimp', 'crab', 'lobster', 'mussel', 'скарид', 'рак', 'миди'],
  soy: ['soy', 'soya', 'tofu', 'соя', 'тофу'],
  sesame: ['sesame', 'tahini', 'сусам', 'тахини'],
};

const MIN_TERM_LENGTH = 3;

export type PantryInput = {
  name: string;
  category?: string;
  aliases?: string[];
};

export type SafePantryResult = {
  safe: PantryInput[];
  excluded: PantryInput[];
};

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

/** Case-insensitive match on a letter/number boundary, with one optional trailing s. */
export function textContainsRestrictionTerm(text: string, term: string): boolean {
  const haystack = normalizeRestrictionText(text);
  const needle = normalizeRestrictionText(term);
  if (!haystack || !needle) return false;
  if (needle.length < MIN_TERM_LENGTH) {
    return haystack === needle || haystack.split(/\s+/).includes(needle);
  }
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(needle)}s?(?![\\p{L}\\p{N}])`, 'u');
  return pattern.test(haystack);
}

function findCanonicalGroup(term: string): string | null {
  const norm = normalizeRestrictionText(term);
  if (!norm) return null;
  for (const [group, synonyms] of Object.entries(ALLERGEN_KEYWORDS)) {
    if (textContainsRestrictionTerm(norm, group) || textContainsRestrictionTerm(group, norm)) return group;
    for (const synonym of synonyms) {
      if (textContainsRestrictionTerm(norm, synonym) || textContainsRestrictionTerm(synonym, norm)) return group;
    }
  }
  return null;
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

function pantryFields(item: PantryInput): string[] {
  return [item.name, item.category ?? '', ...(item.aliases ?? [])].filter((field) => field.trim().length > 0);
}

export function pantryItemIsRestricted(item: PantryInput, restrictions: readonly string[]): boolean {
  const fields = pantryFields(item);
  if (fields.length === 0) return false;
  for (const restriction of restrictions) {
    const terms = expandRestrictionTerms(restriction);
    const matched = fields.some((field) => terms.some((term) => textContainsRestrictionTerm(field, term)));
    if (matched) return true;
  }
  return false;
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

export function parsePantryIngredients(value: unknown): PantryInput[] {
  if (!Array.isArray(value)) return [];
  const items: PantryInput[] = [];
  for (const entry of value) {
    if (typeof entry === 'string') {
      const name = entry.trim();
      if (name) items.push({ name });
      continue;
    }
    if (!entry || typeof entry !== 'object') continue;
    const record = entry as Record<string, unknown>;
    if (typeof record.name !== 'string') continue;
    const name = record.name.trim();
    if (!name) continue;
    const category = typeof record.category === 'string' ? record.category.trim() : '';
    const aliases = Array.isArray(record.aliases)
      ? record.aliases
          .filter((alias): alias is string => typeof alias === 'string')
          .map((alias) => alias.trim())
          .filter(Boolean)
      : [];
    items.push({
      name,
      ...(category ? { category } : {}),
      ...(aliases.length > 0 ? { aliases } : {}),
    });
  }
  return items;
}

export function restrictNameList(names: readonly string[], restrictions: readonly string[]): string[] {
  return filterSafePantry(
    names.map((name) => ({ name })),
    restrictions,
  ).safe.map((item) => item.name);
}
