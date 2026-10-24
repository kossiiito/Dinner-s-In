/**
 * Decides whether a strict pantry list can make a real dish.
 * Keep in sync with supabase/functions/ai-meal-proxy/pantryViability.ts.
 * Quantity is ignored: pantry amounts are often missing or wrong.
 */

export const INSUFFICIENT_PANTRY_MESSAGE =
  "There isn't enough food in your pantry to cook a real meal. Seasonings and liquids alone won't do it.";

export type PantryViabilityOptions = {
  dietTags?: string[];
  allergens?: string[];
};

export type PantryAssessment =
  | { viable: true }
  | {
      viable: false;
      message: string;
      recommended_staples: string[];
    };

const RECOMMENDATION_CANDIDATES = ['eggs', 'rice', 'pasta', 'canned beans', 'potatoes', 'chicken'] as const;

const ALLERGEN_GROUPS: Record<string, RegExp> = {
  peanuts: /\bpeanuts?\b/,
  nuts: /\b(almonds?|walnuts?|cashews?|hazelnuts?|pecans?|pistachios?)\b/,
  gluten: /\b(gluten|wheat|flour|bread|pasta|noodles?|barley|rye|spaghetti|macaroni|tortillas?)\b/,
  dairy: /\b(milk|cheese|butter|cream|yogurts?|yoghurts?)\b/,
  eggs: /\beggs?\b/,
  fish: /\b(fish|salmon|tuna|cod)\b/,
  shellfish: /\b(shrimp|prawns?|crab|lobster)\b/,
  soy: /\b(soy|soya|tofu)\b/,
  sesame: /\bsesame\b/,
};

function normalizeName(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isVegetablePepper(name: string): boolean {
  return name === 'peppers' || /\b(bell|sweet|red|green|yellow|orange)\s+peppers?\b/.test(name);
}

const PHRASE_DESCRIPTORS = ['freshly ground', 'extra virgin'] as const;

const WORD_DESCRIPTORS = new Set([
  'ground',
  'fresh',
  'dried',
  'whole',
  'crushed',
  'black',
  'white',
  'pure',
  'dijon',
  'hot',
  'red',
]);

const OIL_TYPES = [
  'oil',
  'olive oil',
  'vegetable oil',
  'canola oil',
  'sesame oil',
  'coconut oil',
  'avocado oil',
  'cooking oil',
  'sunflower oil',
  'peanut oil',
] as const;

const POWDER_AND_FLAKE_SPICES = [
  'chili powder',
  'chilli powder',
  'onion powder',
  'garlic powder',
  'ginger powder',
  'chili flakes',
  'chili flake',
  'chilli flakes',
  'chilli flake',
  'pepper flakes',
  'pepper flake',
  'onion flakes',
  'onion flake',
  'garlic flakes',
  'garlic flake',
  'ginger flakes',
  'ginger flake',
] as const;

const DRY_SPICES = [
  'cumin',
  'paprika',
  'smoked paprika',
  'oregano',
  'basil',
  'thyme',
  'rosemary',
  'cinnamon',
  'turmeric',
  'nutmeg',
  'cayenne',
  'cayenne pepper',
  'vanilla',
  'vanilla extract',
  'seasoning',
  'seasonings',
  'italian seasoning',
  'spice',
  'spices',
  'bay leaf',
  'bay leaves',
  'peppercorn',
  'peppercorns',
] as const;

const LIQUID_BASES = [
  'chicken',
  'beef',
  'pork',
  'fish',
  'salmon',
  'tuna',
  'cod',
  'turkey',
  'vegetable',
  'bone',
] as const;
const LIQUID_KINDS = ['stock', 'stocks', 'broth', 'bouillon'] as const;

const STAPLE_PHRASES = new Set<string>([
  'water',
  'waters',
  'salt',
  'salts',
  'sea salt',
  'kosher salt',
  'table salt',
  'vinegar',
  'vinegars',
  'rice vinegar',
  'rice wine vinegar',
  'wine vinegar',
  'apple cider vinegar',
  'balsamic vinegar',
  'cider vinegar',
  'malt vinegar',
  'sherry vinegar',
  'distilled vinegar',
  'pepper',
  'black pepper',
  'white pepper',
  'sugar',
  'sugars',
  'brown sugar',
  'granulated sugar',
  'powdered sugar',
  'honey',
  'broth',
  'stock',
  'stocks',
  'bouillon',
  'sauce',
  'sauces',
  'soy sauce',
  'soya sauce',
  'fish sauce',
  'worcestershire sauce',
  'ketchup',
  'mustard',
  'mayo',
  'mayonnaise',
  ...OIL_TYPES,
  ...POWDER_AND_FLAKE_SPICES,
  ...DRY_SPICES,
  ...LIQUID_BASES.flatMap((base) => LIQUID_KINDS.map((kind) => `${base} ${kind}`)),
]);

/** Remove modifiers that are not the food. The last word stays, because it names the ingredient. */
function withoutNeutralDescriptors(name: string): string {
  let text = name;
  for (const descriptor of PHRASE_DESCRIPTORS) {
    text = text.replace(new RegExp(`\\b${descriptor}\\b`, 'g'), ' ');
  }
  const tokens = text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const last = tokens[tokens.length - 1];
  if (!last) return '';
  const head = tokens.slice(0, -1).filter((token) => !WORD_DESCRIPTORS.has(token));
  return [...head, last].join(' ');
}

function isFlakePhrase(core: string): boolean {
  return (
    core === 'pepper flakes' ||
    core === 'pepper flake' ||
    core === 'chili flakes' ||
    core === 'chili flake' ||
    core === 'chilli flakes' ||
    core === 'chilli flake'
  );
}

/** Oils, salt, dried spices, sauces, and other items that cannot be a meal. */
function isStaple(name: string): boolean {
  const core = withoutNeutralDescriptors(name);
  if (isVegetablePepper(name)) return isFlakePhrase(core);
  return STAPLE_PHRASES.has(name) || STAPLE_PHRASES.has(core);
}

/** Flavor bases. Alone, or only with each other, they are not a meal. */
function isAromatic(name: string): boolean {
  return (
    /\b(onions?|shallots?|scallions?)\b/.test(name) ||
    /\bgarlic\b/.test(name) ||
    /\bginger\b/.test(name) ||
    /\b(chilis?|chiles?|chillies|jalapenos?)\b/.test(name) ||
    /\blemons?\b/.test(name) ||
    /\blimes?\b/.test(name)
  );
}

/**
 * One of these can be a simple meal by itself (baked potatoes, fried eggs, a pot of rice).
 * Returns a stable key, or null when the item is not meal-capable.
 */
function mealKey(name: string): string | null {
  if (isStaple(name) || isAromatic(name)) return null;
  if (/\b(pasta|spaghetti|noodles?|macaroni)\b/.test(name)) return 'pasta';
  if (/\beggs?\b/.test(name)) return 'egg';
  if (/\bpotato(?:es)?\b/.test(name)) return 'potato';
  if (/\brice\b/.test(name)) return 'rice';
  if (/\b(bread|tortillas?)\b/.test(name)) return 'bread';
  if (/\b(oats?|oatmeal)\b/.test(name)) return 'oat';
  if (/\bbeans?\b/.test(name)) return 'bean';
  if (/\blentils?\b/.test(name)) return 'lentil';
  if (/\bchickpeas?\b/.test(name)) return 'chickpea';
  if (/\btofu\b/.test(name)) return 'tofu';
  if (/\bchicken\b/.test(name)) return 'chicken';
  if (/\bbeef\b/.test(name)) return 'beef';
  if (/\bpork\b/.test(name)) return 'pork';
  if (/\b(fish|salmon|tuna|cod)\b/.test(name)) return 'fish';
  return null;
}

function isDietExcluded(name: string, dietTags: readonly string[]): boolean {
  const tags = new Set(dietTags.map((tag) => tag.trim().toLowerCase()));
  const meat = /\b(chicken|beef|pork|fish|salmon|tuna|cod|turkey|bacon|sausage|meat|steak|lamb)\b/;
  const animalProduct = /\b(eggs?|milk|cheese|butter|cream|yogurts?|yoghurts?|honey)\b/;
  const gluten = /\b(bread|pasta|flour|wheat|noodles?|spaghetti|macaroni|barley|rye|tortillas?)\b/;
  if ((tags.has('vegan') || tags.has('vegetarian')) && meat.test(name)) return true;
  if (tags.has('vegan') && animalProduct.test(name)) return true;
  if (tags.has('gluten_free') && gluten.test(name)) return true;
  return false;
}

function isAllergenExcluded(name: string, allergens: readonly string[]): boolean {
  for (const raw of allergens) {
    const allergen = normalizeName(raw);
    if (allergen.length < 3) continue;
    for (const [group, pattern] of Object.entries(ALLERGEN_GROUPS)) {
      const namesGroup =
        allergen.includes(group) || group.includes(allergen) || pattern.test(allergen);
      if (namesGroup && pattern.test(name)) return true;
    }
  }
  return false;
}

function isExcluded(name: string, options: PantryViabilityOptions): boolean {
  return isDietExcluded(name, options.dietTags ?? []) || isAllergenExcluded(name, options.allergens ?? []);
}

function recommendationKey(candidate: (typeof RECOMMENDATION_CANDIDATES)[number]): string {
  switch (candidate) {
    case 'eggs':
      return 'egg';
    case 'rice':
      return 'rice';
    case 'pasta':
      return 'pasta';
    case 'canned beans':
      return 'bean';
    case 'potatoes':
      return 'potato';
    case 'chicken':
      return 'chicken';
  }
}

function pantryHasFood(ingredients: readonly string[], key: string): boolean {
  return ingredients.some((ingredient) => mealKey(normalizeName(ingredient)) === key);
}

/** 2–4 basics that would unlock a real recipe, skipping foods they cannot eat or already have. */
export function recommendPantryStaples(
  ingredients: readonly string[],
  options: PantryViabilityOptions = {},
): string[] {
  const allowed = RECOMMENDATION_CANDIDATES.filter((candidate) => !isExcluded(candidate, options));
  const missing = allowed.filter(
    (candidate) => !pantryHasFood(ingredients, recommendationKey(candidate)),
  );
  const picked = [...missing, ...allowed.filter((candidate) => !missing.includes(candidate))].slice(0, 4);
  return picked.length >= 2 ? picked : [...RECOMMENDATION_CANDIDATES].slice(0, 4);
}

export function assessPantryViability(
  ingredients: readonly string[],
  options: PantryViabilityOptions = {},
): PantryAssessment {
  const names = ingredients.map(normalizeName).filter(Boolean).filter((name) => !isExcluded(name, options));
  const seenCores = new Set<string>();
  let mealCapable = false;

  for (const name of names) {
    const key = mealKey(name);
    if (key) {
      mealCapable = true;
      seenCores.add(key);
      continue;
    }
    if (!isStaple(name) && !isAromatic(name)) {
      seenCores.add(name);
    }
  }

  if (mealCapable || seenCores.size >= 2) return { viable: true };

  return {
    viable: false,
    message: INSUFFICIENT_PANTRY_MESSAGE,
    recommended_staples: recommendPantryStaples(ingredients, options),
  };
}
