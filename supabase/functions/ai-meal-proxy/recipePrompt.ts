/**
 * The exact request the meal proxy sends to OpenAI. Kept apart from index.ts
 * (which starts a server on import) so tests and the adherence eval use the
 * production prompt.
 */
import {
  boundedRequestStrings,
  normalizeRestrictionList,
  pantrySafetyPrompt,
  PayloadTooLargeError,
  REQUEST_STRING_LIMIT,
  textMatchesRestriction,
} from './safePantry.ts';
import { goalSoftInstruction } from './goalInstructions.ts';

export type PantryMode = 'pantry_only' | 'mainly_pantry' | 'shopping_trip';

export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack';

/** The meal the caller picked, in the recipe pool's spelling. Null when absent or unknown. */
export function requestedMealType(preferences: Record<string, unknown>): MealType | null {
  const meal = preferences.meal_preferences as { meal_type?: unknown } | undefined;
  const picked = Array.isArray(meal?.meal_type) ? String(meal.meal_type[0]).toLowerCase() : '';
  return picked === 'breakfast' || picked === 'lunch' || picked === 'dinner' || picked === 'snack' ? picked : null;
}

const DEFAULT_RECIPE_MODEL = 'gpt-6-luna';
export const PROMPT_VERSION = 'v9';
const MAX_COMPLETION_TOKENS = 8000;

export function recipeModel(): string {
  const configured = Deno.env.get('RECIPE_MODEL')?.trim();
  return configured ? configured : DEFAULT_RECIPE_MODEL;
}

function recipeReasoningEffort(): 'none' | 'minimal' | 'low' | 'medium' | 'high' {
  const configured = Deno.env.get('RECIPE_REASONING_EFFORT')?.trim().toLowerCase();
  if (
    configured === 'none' ||
    configured === 'minimal' ||
    configured === 'low' ||
    configured === 'medium' ||
    configured === 'high'
  ) {
    return configured;
  }
  // At 'medium' about one request in eight ran past the 20 s model timeout; 'low' stayed
  // near 12 s at most with the same adherence (scripts/eval_recipe_adherence.ts).
  return 'low';
}
export const NUTRITION_DISCLAIMER = 'Informational estimate only; not medical advice.';

export const KEYWORD_LABELS: Record<string, string> = {
  high_protein: 'high protein',
  low_carb: 'low carb',
  vegan: 'vegan',
  vegetarian: 'vegetarian',
  low_fat: 'low fat',
  gluten_free: 'gluten free',
  keto: 'keto',
  pescatarian: 'pescatarian',
};

export function sanitizeSpiceLabels(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return Array.from(
    new Set(
      value
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item.trim().replace(/\s+/g, ' ').slice(0, 40))
        .filter(Boolean),
    ),
  )
    .sort()
    .slice(0, 40);
}

function spiceConflictsWithAvoidance(spice: string, avoidanceTerms: readonly string[]): boolean {
  return avoidanceTerms.some((term) => textMatchesRestriction(spice, term));
}

export function filterAvailableSpices(value: unknown, avoidanceTerms: readonly string[]): string[] {
  return sanitizeSpiceLabels(value).filter((spice) => !spiceConflictsWithAvoidance(spice, avoidanceTerms));
}

export type CombinedRestrictions = {
  allergens: string[];
  dislikes: string[];
  likes: string[];
  diet_tags: string[];
  member_count: number;
};

export function dedupeStrings(
  values: unknown,
  limit?: { maxItems: number; maxLength: number },
): string[] {
  if (limit) {
    const bounded = boundedRequestStrings(values, limit);
    if (bounded === null) throw new PayloadTooLargeError();
    return bounded;
  }
  if (!Array.isArray(values)) return [];
  return Array.from(
    new Set(
      values
        .filter((v): v is string => typeof v === 'string')
        .map((v) => v.trim())
        .filter(Boolean),
    ),
  ).sort();
}

const USE_SOON_INSTRUCTION =
  'USE-SOON MODE: The pantry list contains ONLY ingredients that expire within a few days. Prioritize using as many of them as possible so they are not wasted. The recipe should center on these expiring items.';

const CULINARY_RULES = `CULINARY RULES — HARD:
- Every ingredient in "ingredients" MUST be used in "steps". Never list a phantom item such as unused water, an extra egg, or a garnish that the steps never touch.
- Never mention a food in the title, steps, or a garnish unless that food is in "ingredients". No mint in the title unless mint is listed. No lemon zest unless lemon is listed.
- If one ingredient is split across parts of the dish, state the portions in the ingredient "notes" and again in the steps. Do not invent a second copy of that ingredient.
- "name" is the food only. Never put a cooking action, technique, time, temperature, or instruction in the name.
- "notes" may only be a prep state or a portion split, such as "chopped", "for the salad", or "half for the patties". Sautéing, baking, simmering, and every other cooking action belong only in "steps".
- Cucumbers and other fresh salad vegetables stay raw. NEVER bake, roast, or pan-fry a cucumber. A raw chopped vegetable mix is a salad, relish, or salsa — never a ragout or a stew.
- Do not dump raw eggs or cold dairy into an overcrowded skillet of fried ground meat unless the dish is an intentional scramble or shakshuka.
- Seasonings that are to taste use amount 0 and unit "". The app shows that as "To taste". Never put a literal 0 in the ingredient name.
- Pluralize count nouns: "1 Egg" / "2 Eggs", "1 Lemon" / "2 Lemons".
- Units must be one of: g, ml, tbsp, tsp, count. Do not use pounds, ounces, or cups.
- "minutes" is preparation plus active cooking time.
- Give every oven or cooking temperature in both scales, Fahrenheit first, like "375°F (190°C)".
- "nutrition_per_100g" is a realistic estimate from the actual ingredient weights and typical macro densities of the finished dish. Do not return a static placeholder near 200 kcal and 14 g protein.`;

const OWNED_FLAVOR_CLAUSE =
  ' Baseline staples (water, salt, black pepper, cooking oil) and items in available_spices are already owned, even when they are absent from the pantry list. Mark them from_pantry true with amount 0 and unit "". They do not make a meal by themselves.';

const PANTRY_MODE_INSTRUCTIONS: Record<PantryMode, string> = {
  pantry_only:
    'PANTRY MODE — "Only what I have": Every ingredient MUST come from the provided pantry list, plus baseline staples and available_spices. Do NOT invent a dish from seasonings, oils, water, sauces, broth, or aromatics alone (onion, garlic, ginger, chili, lemon, lime). One mild item such as a single onion or a head of lettuce is not a meal. A meal-capable food such as potatoes, eggs, rice, pasta, bread, or chicken may stand alone. If the pantry cannot make a real dish, set status to "insufficient_ingredients", write a short message, and list 2 to 4 recommended_staples (choose from eggs, rice, pasta, canned beans, potatoes, chicken; skip items already in the pantry or blocked by allergens or diet). For that status leave title "", minutes 0, servings 0, ingredients [], and steps []. If you can cook a real dish, set status to "success", fill the recipe, set from_pantry true on every ingredient, and leave message "" and recommended_staples [].' +
    OWNED_FLAVOR_CLAUSE,
  mainly_pantry:
    'PANTRY MODE — "Mainly what I have": Prefer using the provided pantry ingredients as the base of the recipe. You may add a small number of missing ingredients (ideally 3 or fewer) if they meaningfully improve the dish. Mark from_pantry accurately per ingredient — true for items in the pantry list, false for anything the user needs to buy.' +
    OWNED_FLAVOR_CLAUSE,
  shopping_trip:
    'PANTRY MODE — "I\'ll go shopping": The user plans to go grocery shopping and wants inspiration, not a pantry-clearing recipe. Intentionally design a recipe that mostly requires NEW ingredients the user does not currently have — treat the pantry list only as light flavor inspiration, using at most one or two pantry items if they fit naturally. Mark from_pantry accurately per ingredient (most should be false).' +
    OWNED_FLAVOR_CLAUSE,
};

function flavorInventoryInstruction(spices: readonly string[]): string {
  const owned = spices.length > 0 ? spices.join(', ') : 'none';
  return `FLAVOR INVENTORY — HARD:
- Baseline kitchen staples are always available: water, salt, black pepper, and cooking oil (sunflower oil or olive oil). Use one only when a step actually uses it. Set amount to 0, unit to "", and from_pantry to true. Do not assign grams.
- Owned herbs, spices, condiments, and sweeteners: [${owned}]. You may use any of them to build flavor. Set amount to 0, unit to "", and from_pantry to true. Do not assign grams.
- Do not add any herb, spice, sauce, condiment, or sweetener outside that owned list, including in the title or steps. When the owned list is none, use none of them. Salt and black pepper remain allowed.
- These staples and owned flavor items never count as a meal by themselves.`;
}

export function collectAvoidanceTerms(
  preferences: Record<string, unknown>,
  extraRestrictions: Record<string, unknown> = {},
): string[] {
  const combined = preferences.combined_restrictions as CombinedRestrictions | undefined;
  return normalizeRestrictionList([
    ...dedupeStrings(preferences.allergens),
    ...dedupeStrings(preferences.excluded_ingredients),
    ...dedupeStrings(combined?.allergens),
    ...dedupeStrings(combined?.dislikes),
    ...dedupeStrings(extraRestrictions.allergies ?? extraRestrictions.allergens, REQUEST_STRING_LIMIT),
    ...dedupeStrings(extraRestrictions.dislikes, REQUEST_STRING_LIMIT),
    ...dedupeStrings(extraRestrictions.excludedIngredients, REQUEST_STRING_LIMIT),
  ]);
}

const RECIPE_INGREDIENT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    name: { type: 'string' },
    amount: { type: 'number' },
    unit: { type: 'string' },
    from_pantry: { type: 'boolean' },
    notes: { type: ['string', 'null'] },
  },
  required: ['name', 'amount', 'unit', 'from_pantry', 'notes'],
} as const;

const NUTRITION_RESPONSE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    calories: { type: 'number' },
    protein_g: { type: 'number' },
    carbs_g: { type: 'number' },
    fat_g: { type: 'number' },
    fiber_g: { type: 'number' },
    sugar_g: { type: 'number' },
  },
  required: ['calories', 'protein_g', 'carbs_g', 'fat_g', 'fiber_g', 'sugar_g'],
} as const;

const PANTRY_ONLY_RESPONSE_FORMAT = {
  type: 'json_schema',
  json_schema: {
    name: 'pantry_only_meal',
    strict: true,
    schema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        status: { type: 'string', enum: ['success', 'insufficient_ingredients'] },
        title: { type: 'string' },
        minutes: { type: 'integer' },
        servings: { type: 'integer' },
        ingredients: { type: 'array', items: RECIPE_INGREDIENT_SCHEMA },
        steps: { type: 'array', items: { type: 'string' } },
        nutrition_disclaimer: { type: 'string' },
        nutrition_per_100g: NUTRITION_RESPONSE_SCHEMA,
        message: { type: 'string' },
        recommended_staples: { type: 'array', items: { type: 'string' } },
      },
      required: [
        'status',
        'title',
        'minutes',
        'servings',
        'ingredients',
        'steps',
        'nutrition_disclaimer',
        'nutrition_per_100g',
        'message',
        'recommended_staples',
      ],
    },
  },
};

const RECIPE_RESPONSE_FORMAT = {
  type: 'json_schema',
  json_schema: {
    name: 'meal_recipe',
    strict: true,
    schema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        title: { type: 'string' },
        minutes: { type: 'integer' },
        servings: { type: 'integer' },
        ingredients: { type: 'array', items: RECIPE_INGREDIENT_SCHEMA },
        steps: { type: 'array', items: { type: 'string' } },
        nutrition_disclaimer: { type: 'string' },
        nutrition_per_100g: NUTRITION_RESPONSE_SCHEMA,
      },
      required: [
        'title',
        'minutes',
        'servings',
        'ingredients',
        'steps',
        'nutrition_disclaimer',
        'nutrition_per_100g',
      ],
    },
  },
};

export const CUISINES = [
  'American',
  'Italian',
  'Mexican',
  'Asian',
  'Mediterranean',
  'Indian',
  'Middle Eastern',
  'Bulgarian',
];

// Without these the model reads the choices as hints inside a JSON blob: it serves
// breakfast food for dinner and calls every recipe Easy.
const MEAL_TYPE_RULES: Record<MealType, string> = {
  breakfast:
    'BREAKFAST. What people in the US and UK eat in the morning, such as eggs, oats, porridge, pancakes, toast, yogurt, fruit, or breakfast potatoes. Not a curry, roast, pasta, or meat-and-rice plate.',
  lunch:
    'LUNCH. A midday meal, lighter and simpler than dinner, such as a sandwich, wrap, toastie, salad, soup, or grain bowl. Not a sweet breakfast dish and not a heavy cooked main with sides.',
  dinner:
    'DINNER. A savory evening main course: a protein or hearty base with vegetables or a side. Not a sandwich, melt, or toast, and never a breakfast dish such as a breakfast bake, scramble, eggs on toast, porridge, pancakes, or French toast. If the pantry is mostly breakfast food, turn it into a supper such as a pasta, gratin, soup, or rice dish when the pantry mode allows.',
  snack:
    'SNACK. A small bite eaten between meals, about 150 to 300 kcal per serving, such as a dip, toast fingers, fruit with yogurt, energy bites, or crispy potatoes. Never a plated main course or a full breakfast.',
};

const COOKING_TIME_RULES: Record<string, string> = {
  'Up to 15 min': '"minutes" must be 15 or less.',
  'Up to 30 min': '"minutes" must be 30 or less.',
  'Up to 45 min': '"minutes" must be 45 or less.',
  '45+ min': '"minutes" must be 45 or more: a slower dish such as a braise, stew, roast, or bake.',
};

const HONEST_TIME =
  'Count every stage, including chopping, oven preheating, and simmering rice or potatoes. If a dish does not fit, choose another dish; never write a smaller number than it really takes.';

const DIFFICULTY_RULES: Record<string, string> = {
  Easy: 'EASY. A beginner can make it: basic techniques, at most 6 short steps, one or two pans.',
  Medium:
    'MEDIUM. Clearly more than a beginner dish: at least two separately prepared components, at least one technique that needs attention (such as a pan sauce, a roux-thickened sauce, a dough or batter, breading, or folding), and 6 to 8 steps.',
  Advanced:
    'ADVANCED. A challenge for a confident cook: three or more components and demanding techniques (such as making a dough, a reduced or emulsified sauce, stuffing and shaping, or careful temperature control), and 8 or more steps. A simple skillet or one-pot dish does not qualify.',
};

/** Only known values reach the system prompt. */
function choiceRules(preferences: Record<string, unknown>, strictPantry: boolean): string {
  const meal = (preferences.meal_preferences ?? {}) as Record<string, unknown>;
  const picked = (group: string) => (Array.isArray(meal[group]) ? (meal[group] as unknown[]).map(String) : []);
  const lines: string[] = [];
  const mealType = requestedMealType(preferences);
  if (mealType) lines.push(`- Meal type: ${MEAL_TYPE_RULES[mealType]}`);
  const time = COOKING_TIME_RULES[picked('cooking_time')[0]];
  if (time) lines.push(`- Time: ${time} ${HONEST_TIME}`);
  const difficulty = DIFFICULTY_RULES[picked('difficulty')[0]];
  if (difficulty) lines.push(`- Difficulty: ${difficulty}`);
  const cuisines = picked('cuisine').filter((item) => CUISINES.includes(item));
  if (cuisines.length > 0) {
    lines.push(
      `- Cuisine: ${cuisines.join(' or ')}. The dish must be recognizably from that cuisine: start from one of its well-known dishes, not a generic skillet with one of its spices.`,
    );
  }
  if (lines.length === 0) return '';
  const pantryNote = strictPantry
    ? ' With "Only what I have", make the closest fit the pantry allows; these lines alone are never a reason for insufficient_ingredients.'
    : '';
  return `\nTHE REQUEST. Allergen, diet, and pantry rules always come first; within them, follow every line.${pantryNote}\n${lines.join('\n')}`;
}

export type RecipeRequestInput = {
  ingredients: string[];
  preferences: Record<string, unknown>;
  servings?: number;
  keywords: string[];
  pantryMode: PantryMode;
  useSoonOnly?: boolean;
  excludedTitles?: string[];
  strictAllergenRetry?: boolean;
  allergenRestrictionsForStrict?: string[];
  strictExcludedTitleRetry?: boolean;
  strictCulinaryRetry?: boolean;
  culinaryViolations?: string[];
};

export function buildRecipeRequest(input: RecipeRequestInput) {
  const {
    ingredients,
    preferences,
    servings,
    keywords,
    pantryMode,
    useSoonOnly = false,
    excludedTitles = [],
    strictAllergenRetry = false,
    allergenRestrictionsForStrict = [],
    strictExcludedTitleRetry = false,
    strictCulinaryRetry = false,
    culinaryViolations = [],
  } = input;

  const avoidanceTerms = collectAvoidanceTerms(preferences);
  const availableSpices = filterAvailableSpices(preferences.available_spices, avoidanceTerms);
  const flavorInstruction = `\n${flavorInventoryInstruction(availableSpices)}`;
  const combined = preferences.combined_restrictions as CombinedRestrictions | undefined;
  const combinedInstruction = combined
    ? `\nCombined household/group restrictions to respect (from linked child/baby profiles and/or a "Share a dinner" session with ${combined.member_count || 'multiple'} people): ` +
      `hard-avoid allergens [${combined.allergens.join(', ') || 'none'}]; hard-avoid disliked ingredients [${combined.dislikes.join(', ') || 'none'}]; ` +
      `diet types to honor [${combined.diet_tags.join(', ') || 'none'}]; prefer liked ingredients when possible [${combined.likes.join(', ') || 'none'}]. ` +
      `This recipe must be safe and suitable for EVERYONE in the group — allergens and disliked foods are non-negotiable.`
    : '';

  const servingsInstruction = servings
    ? `\nScale ingredient amounts so the recipe serves exactly ${servings} people. Set "servings" to ${servings}.`
    : '';
  const keywordLabels = keywords.map((k) => KEYWORD_LABELS[k]).filter(Boolean);
  const keywordInstruction =
    keywordLabels.length > 0
      ? `\nThe recipe must satisfy these dietary preferences: ${keywordLabels.join(', ')}.`
      : '';

  const pantryModeInstruction = `\n${PANTRY_MODE_INSTRUCTIONS[pantryMode]}`;
  const useSoonInstruction = useSoonOnly ? `\n${USE_SOON_INSTRUCTION}` : '';
  const strictAllergenInstruction = strictAllergenRetry
    ? `\nCRITICAL ALLERGEN RETRY: Your previous recipe included a forbidden food. Generate a completely different recipe that contains ZERO trace of these allergens or disliked ingredients in any ingredient, title, or step: [${allergenRestrictionsForStrict.join(', ')}]. Double-check every ingredient name.`
    : '';
  const excludedTitlesInstruction =
    excludedTitles.length > 0
      ? `\nEXCLUDED TITLES — HARD RULE: You MUST NOT use any title from this list, including with different capitalization or spacing. Create a meaningfully different dish and choose a new title: [${excludedTitles.join(', ')}].`
      : '';
  const strictExcludedTitleInstruction = strictExcludedTitleRetry
    ? '\nCRITICAL TITLE RETRY: Your previous title was excluded. Generate a completely different recipe and title; verify the title is not in the excluded list before responding.'
    : '';
  const culinaryRetryInstruction =
    strictCulinaryRetry && culinaryViolations.length > 0
      ? `\nCRITICAL CULINARY RETRY: The previous recipe broke these rules: ${culinaryViolations.slice(0, 8).join('; ')}. Generate the recipe again. Every listed ingredient must be used in the steps. Do not cook cucumbers with heat. Do not name a food in the title or steps unless it is in the ingredient list. Keep cooking actions out of ingredient names and notes.`
      : '';

  const strictPantry = pantryMode === 'pantry_only';
  const safetyClauses = pantrySafetyPrompt(pantryMode, avoidanceTerms);
  const safetyDirective = safetyClauses ? `\n${safetyClauses}` : '';
  const ingredientContract = '{name, amount, unit, from_pantry, notes}';
  const contract = strictPantry
    ? `Required JSON fields: status ("success" or "insufficient_ingredients"), title, minutes (integer), servings (integer), ingredients (array of ${ingredientContract}), steps (array of strings), nutrition_disclaimer (exactly: "${NUTRITION_DISCLAIMER}"), nutrition_per_100g (calories, protein_g, carbs_g, fat_g, fiber_g, sugar_g), message, recommended_staples.`
    : `Required JSON fields: title, minutes (integer, preparation plus active cooking), servings (integer, number of people it serves), ingredients (array of ${ingredientContract}), steps (array of strings), nutrition_disclaimer (exactly: "${NUTRITION_DISCLAIMER}"), nutrition_per_100g (calories, protein_g, carbs_g, fat_g, fiber_g, sugar_g — a realistic estimate per 100g of the finished, cooked dish).`;

  const system = `You are a culinary assistant. Respond with JSON only. No medical claims. Respect allergens — they are safety-critical, never include an avoided allergen.
Use spice level, budget, equipment, cooking style, and custom preferences from meal_preferences as soft cooking preferences. Do not treat custom preferences as allergy or safety rules; never let them override allergens or other hard restrictions.${goalSoftInstruction(preferences.goals)}${choiceRules(preferences, strictPantry)}
${contract}
${CULINARY_RULES}${flavorInstruction}${pantryModeInstruction}${safetyDirective}${useSoonInstruction}${servingsInstruction}${keywordInstruction}${combinedInstruction}${strictAllergenInstruction}${excludedTitlesInstruction}${strictExcludedTitleInstruction}${culinaryRetryInstruction}`;

  const user = JSON.stringify({
    pantry: ingredients,
    available_spices: availableSpices,
    preferences,
    servings,
    dietary_keywords: keywordLabels,
    pantry_mode: pantryMode,
    use_soon_only: useSoonOnly,
    excluded_titles: excludedTitles,
  });

  return {
    model: recipeModel(),
    reasoning_effort: recipeReasoningEffort(),
    max_completion_tokens: MAX_COMPLETION_TOKENS,
    response_format: strictPantry ? PANTRY_ONLY_RESPONSE_FORMAT : RECIPE_RESPONSE_FORMAT,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
  };
}
