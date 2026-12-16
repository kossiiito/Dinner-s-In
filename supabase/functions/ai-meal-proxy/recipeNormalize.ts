/**
 * Cleans model ingredient rows and flags recipes that list unused foods
 * or cook cucumber with heat. Steps are never rewritten here.
 */

export type NormalizedIngredient = {
  name: string;
  amount: number;
  unit: string;
  from_pantry: boolean;
  notes: string | null;
};

type RecipeShape = {
  ingredients: ReadonlyArray<{ name: string }>;
  steps: readonly string[];
};

const UNIT_ALIASES: Record<string, string> = {
  g: 'g',
  gram: 'g',
  grams: 'g',
  ml: 'ml',
  milliliter: 'ml',
  milliliters: 'ml',
  millilitre: 'ml',
  millilitres: 'ml',
  tbsp: 'tbsp',
  tablespoon: 'tbsp',
  tablespoons: 'tbsp',
  tsp: 'tsp',
  teaspoon: 'tsp',
  teaspoons: 'tsp',
  count: 'count',
};

const COUNTABLES: Record<string, { one: string; many: string }> = {
  egg: { one: 'Egg', many: 'Eggs' },
  eggs: { one: 'Egg', many: 'Eggs' },
  lemon: { one: 'Lemon', many: 'Lemons' },
  lemons: { one: 'Lemon', many: 'Lemons' },
  onion: { one: 'Onion', many: 'Onions' },
  onions: { one: 'Onion', many: 'Onions' },
  clove: { one: 'Clove', many: 'Cloves' },
  cloves: { one: 'Clove', many: 'Cloves' },
  tomato: { one: 'Tomato', many: 'Tomatoes' },
  tomatoes: { one: 'Tomato', many: 'Tomatoes' },
  potato: { one: 'Potato', many: 'Potatoes' },
  potatoes: { one: 'Potato', many: 'Potatoes' },
};

const HEAT_VERB =
  /\b(?:bake|baked|baking|roast|roasted|roasting|fry|fried|frying|pan-fry|pan-fried|pan fry|pan fried|saute|sauteed|sauté|sautéed)\b/i;
const CUCUMBER = /\bcucumbers?\b/i;

const CUT_WORD = /^(?:thighs?|breasts?|drumsticks?|wings?|fill?ets?|chops?|cloves?)$/;
// Only varieties that name the food alone: "cream" or "cottage" would match unrelated words.
const CHEESE_VARIETY =
  /^(?:cheddar|parmesan|mozzarella|feta|gouda|ricotta|provolone|gruyere|gruyère|halloumi|jack|brie|pecorino|paneer|emmental)$/;
// A next word that makes it another food: "chicken broth" is not the thighs.
const OTHER_FOOD = '(?!\\s+(?:broth|stock|bouillon|soup|sauce|seasoning|powder|salt|oil)\\b)';

function canonicalUnit(unit: string): string {
  const key = unit.trim().toLowerCase();
  return UNIT_ALIASES[key] ?? unit.trim();
}

function isToTaste(amount: unknown, unit: string): boolean {
  const unitKey = unit.trim().toLowerCase();
  if (unitKey === 'to taste' || unitKey === 'as desired') return true;
  if (typeof amount === 'number') return amount === 0;
  if (typeof amount !== 'string') return false;
  const text = amount.trim().toLowerCase();
  if (text === 'to taste' || text === 'as desired' || text === '0') return true;
  const parsed = Number(text);
  return Number.isFinite(parsed) && parsed === 0;
}

function pluralizeName(name: string, amount: number, unit: string): string {
  if (unit !== '' && unit !== 'count') return name;
  const forms = COUNTABLES[name.trim().toLowerCase()];
  if (!forms) return name;
  return amount > 1 ? forms.many : forms.one;
}

function countableVariants(name: string): string[] {
  const key = name.trim().toLowerCase();
  const forms = COUNTABLES[key];
  if (!forms) return [key];
  return Array.from(new Set([key, forms.one.toLowerCase(), forms.many.toLowerCase()]));
}

/**
 * A multi-word name counts as used when its last word shows up in the steps,
 * so "black pepper" matches "season with pepper" while a fully absent item does not.
 */
function nameVariants(name: string): string[] {
  const normalized = name.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!normalized) return [];
  const words = normalized.split(' ');
  const bases = words.length > 1 ? [normalized, words[words.length - 1]] : [normalized];
  return Array.from(new Set(bases.flatMap((base) => countableVariants(base))));
}

/** Steps say "chicken" for chicken thighs and "cheddar" for cheddar cheese. Empty otherwise. */
function shortName(name: string): string {
  const [food, kind] = name.trim().toLowerCase().split(/\s+/).slice(-2);
  if (!kind) return '';
  return CUT_WORD.test(kind) || (kind === 'cheese' && CHEESE_VARIETY.test(food)) ? food : '';
}

function containsTerm(haystack: string, term: string, notBefore = ''): boolean {
  if (!term) return false;
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![a-z0-9])${escaped}(?![a-z0-9])${notBefore}`, 'i').test(haystack);
}

export function normalizeIngredient(raw: unknown): NormalizedIngredient | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Record<string, unknown>;
  const name = typeof item.name === 'string' ? item.name.trim() : '';
  if (!name) return null;

  const unitRaw = typeof item.unit === 'string' ? item.unit.trim() : '';
  let amount: number;
  let unit: string;
  if (isToTaste(item.amount, unitRaw)) {
    amount = 0;
    unit = '';
  } else {
    const parsed =
      typeof item.amount === 'number'
        ? item.amount
        : typeof item.amount === 'string'
          ? Number(item.amount.trim())
          : NaN;
    if (!Number.isFinite(parsed) || parsed < 0) return null;
    amount = parsed;
    unit = canonicalUnit(unitRaw);
  }

  const notes = typeof item.notes === 'string' && item.notes.trim() ? item.notes.trim() : null;
  return {
    name: pluralizeName(name, amount, unit),
    amount,
    unit,
    from_pantry: item.from_pantry === true,
    notes,
  };
}

export function normalizeIngredientList(value: unknown): NormalizedIngredient[] {
  if (!Array.isArray(value)) return [];
  return value.map(normalizeIngredient).filter((item): item is NormalizedIngredient => item !== null);
}

export function unusedIngredientNames(recipe: RecipeShape): string[] {
  const stepsText = recipe.steps.join('\n');
  return recipe.ingredients
    .map((item) => item.name)
    .filter((name) =>
      name.trim() &&
      !nameVariants(name).some((variant) => containsTerm(stepsText, variant)) &&
      !containsTerm(stepsText, shortName(name), OTHER_FOOD)
    );
}

export function cucumberIsCookedWithHeat(steps: readonly string[]): boolean {
  return steps.some((step) => CUCUMBER.test(step) && HEAT_VERB.test(step));
}

export function findCulinaryViolations(recipe: RecipeShape): string[] {
  const violations = unusedIngredientNames(recipe).map((name) => `unused ingredient: ${name}`);
  if (cucumberIsCookedWithHeat(recipe.steps)) {
    violations.push('cucumber is baked, roasted, or fried');
  }
  return violations;
}

export function stripUnusedIngredients<T extends { ingredients: Array<{ name: string }>; steps: string[] }>(
  recipe: T,
): T {
  const unused = new Set(unusedIngredientNames(recipe));
  if (unused.size === 0) return recipe;
  const ingredients = recipe.ingredients.filter((item) => !unused.has(item.name));
  if (ingredients.length === 0) return recipe;
  return { ...recipe, ingredients };
}
