import type { MealRecipe } from '@/features/suggestions/hooks/useSuggestionsQuery';

/** Canonical allergen groups with BG + EN keyword synonyms for substring matching. */
export const ALLERGEN_KEYWORDS: Record<string, string[]> = {
  peanuts: ['peanut', 'peanuts', 'groundnut', 'фъстък', 'фъстъци', 'фисташ'],
  nuts: [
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
    'глютен',
    'пшеница',
    'пшенично',
    'брашно',
    'хляб',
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
  ],
  eggs: ['egg', 'eggs', 'eggwhite', 'egg white', 'яйце', 'яйца', 'жълтък', 'белтък'],
  fish: [
    'fish',
    'salmon',
    'tuna',
    'cod',
    'trout',
    'sardine',
    'anchovy',
    'haddock',
    'риба',
    'риби',
    'сьомга',
    'тон',
    'скумрия',
    'треска',
    'пъстърва',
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

const MIN_TERM_LENGTH = 3;

function normalize(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .normalize('NFD')
    .replace(/\p{M}/gu, '');
}

function findCanonicalGroup(term: string): string | null {
  const norm = normalize(term);
  for (const [group, synonyms] of Object.entries(ALLERGEN_KEYWORDS)) {
    if (norm.includes(group) || group.includes(norm)) return group;
    for (const synonym of synonyms) {
      const synNorm = normalize(synonym);
      if (norm.includes(synNorm) || synNorm.includes(norm)) return group;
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

  return Array.from(terms).filter((t) => t.length >= MIN_TERM_LENGTH || t.length === norm.length);
}

function termsMatch(text: string, term: string): boolean {
  if (!text || !term) return false;
  if (term.length < MIN_TERM_LENGTH) {
    return text === term || text.split(/\s+/).includes(term);
  }
  return text.includes(term);
}

/**
 * Returns human-readable violation strings for ingredients that match user allergen restrictions.
 * Checks ingredient names (and optionally other text fields) against restriction keywords.
 */
export function findAllergenViolations(ingredients: string[], restrictions: string[]): string[] {
  if (restrictions.length === 0 || ingredients.length === 0) return [];

  const uniqueRestrictions = Array.from(
    new Set(restrictions.map((r) => r.trim()).filter(Boolean)),
  );
  const violations: string[] = [];

  for (const rawIngredient of ingredients) {
    const ingredient = normalize(rawIngredient);
    if (!ingredient) continue;

    for (const restriction of uniqueRestrictions) {
      const terms = expandRestrictionTerms(restriction);
      const matched = terms.some((term) => termsMatch(ingredient, term));
      if (matched) {
        violations.push(`${restriction} → ${rawIngredient}`);
        break;
      }
    }
  }

  return violations;
}

export type RecipeForSafety = Pick<MealRecipe, 'title' | 'ingredients' | 'steps'>;

/** Collect all searchable text from a recipe (ingredients, title, steps). */
export function recipeTextFields(recipe: RecipeForSafety): string[] {
  return [
    ...recipe.ingredients.map((i) => i.name),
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
        .map((v) => v.trim())
        .filter(Boolean),
    ),
  );
}
