import type { MealRecipe } from '@/features/suggestions/hooks/useSuggestionsQuery';

/**
 * Canonical allergen groups. A label maps to a group only by an exact normalized
 * name or synonym. Food text then matches on a letter boundary with the endings
 * in inflectedTerm. Keep these tables and the matcher equal to safePantry.ts.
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

function normalize(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .normalize('NFD')
    .replace(/\p{M}/gu, '');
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

function textContainsRestrictionTerm(text: string, term: string): boolean {
  const haystack = normalize(text);
  const needle = normalize(term);
  if (!haystack || !needle) return false;
  if (needle.length < MIN_TERM_LENGTH) {
    return haystack === needle || haystack.split(/\s+/).includes(needle);
  }
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${inflectedTerm(needle)}(?![\\p{L}\\p{N}])`, 'u');
  return pattern.test(hideSeedKernels(haystack));
}

function findCanonicalGroup(term: string): string | null {
  const norm = normalize(term);
  if (!norm) return null;
  for (const [group, synonyms] of Object.entries(ALLERGEN_KEYWORDS)) {
    if (norm === normalize(group)) return group;
    for (const synonym of synonyms) {
      if (norm === normalize(synonym)) return group;
    }
  }
  return null;
}

/** Expand a user restriction into search terms (restriction text + known synonyms). */
export function expandRestrictionTerms(restriction: string): string[] {
  const norm = normalize(restriction);
  if (!norm) return [];

  const terms = new Set<string>([norm]);
  const group = findCanonicalGroup(norm);
  if (group) {
    terms.add(group);
    for (const synonym of ALLERGEN_KEYWORDS[group]) {
      terms.add(normalize(synonym));
    }
  }

  return Array.from(terms).filter((term) => term.length >= MIN_TERM_LENGTH || term.length === norm.length);
}

function textMatchesRestriction(text: string, restriction: string): boolean {
  if (expandRestrictionTerms(restriction).some((term) => textContainsRestrictionTerm(text, term))) {
    return true;
  }
  const group = findCanonicalGroup(restriction);
  if (!group) return false;
  return Object.entries(DERIVED_ALLERGEN_TERMS).some(
    ([phrase, groups]) => groups.includes(group) && textContainsRestrictionTerm(text, phrase),
  );
}

/**
 * Returns human-readable violation strings for ingredients that match user allergen restrictions.
 * Checks ingredient names (and optionally other text fields) against restriction keywords.
 */
export function findAllergenViolations(ingredients: string[], restrictions: string[]): string[] {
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

export type RecipeForSafety = Pick<MealRecipe, 'title' | 'steps'> & {
  ingredients: Array<Pick<MealRecipe['ingredients'][number], 'name' | 'notes'>>;
};

/** Title, each ingredient name, its notes, and the steps. */
export function recipeTextFields(recipe: RecipeForSafety): string[] {
  return [
    ...recipe.ingredients.flatMap((ingredient) => [ingredient.name, ingredient.notes ?? '']),
    recipe.title,
    ...(recipe.steps ?? []),
  ].filter(Boolean);
}

export function isRecipeSafeForRestrictions(recipe: RecipeForSafety, restrictions: string[]): boolean {
  return findAllergenViolations(recipeTextFields(recipe), restrictions).length === 0;
}

/** Merge user, family profile, and dinner-share allergen lists into a deduplicated array. */
export function mergeAllergenRestrictions(...sources: (string[] | undefined)[]): string[] {
  return Array.from(
    new Set(
      sources
        .flatMap((list) => list ?? [])
        .map((value) => value.trim())
        .filter(Boolean),
    ),
  );
}
