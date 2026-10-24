export type IllustrationIngredient = {
  name: string;
};

export type IllustrationRecipe = {
  title: string;
  ingredients: IllustrationIngredient[];
  steps: string[];
};

export type IllustrationSubject = {
  protein: string;
  method: string;
  visible: string[];
};

const PROTEINS = [
  'chicken',
  'turkey',
  'salmon',
  'shrimp',
  'prawns',
  'prawn',
  'tilapia',
  'scallops',
  'scallop',
  'chickpeas',
  'chickpea',
  'lentils',
  'lentil',
  'sausage',
  'bacon',
  'tofu',
  'tempeh',
  'steak',
  'lamb',
  'beef',
  'pork',
  'duck',
  'tuna',
  'cod',
  'crab',
  'fish',
  'eggs',
  'egg',
  'beans',
  'bean',
] as const;

const METHODS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /\b(roast|roasted|roasting)\b/i, label: 'roasted' },
  { pattern: /\b(bake|baked|baking)\b/i, label: 'baked' },
  { pattern: /\b(grill|grilled|grilling)\b/i, label: 'grilled' },
  { pattern: /\b(steam|steamed|steaming)\b/i, label: 'steamed' },
  { pattern: /\b(boil|boiled|simmer|simmered|stew|stewed|braise|braised)\b/i, label: 'simmered' },
  { pattern: /\b(fry|fried|frying|saute|sauted|sauteed|sauté|sautéed|skillet|sear|seared)\b/i, label: 'skillet-cooked' },
  { pattern: /\b(salad|uncooked|no-cook)\b/i, label: 'fresh and uncooked' },
];

const STAPLES = new Set([
  'salt',
  'black pepper',
  'pepper',
  'water',
  'oil',
  'olive oil',
  'sunflower oil',
  'vegetable oil',
  'cooking oil',
]);

function cleanName(name: string): string {
  return name.replace(/\s+/g, ' ').trim().slice(0, 80);
}

function ingredientNames(recipe: IllustrationRecipe): string[] {
  return recipe.ingredients
    .map((ingredient) => cleanName(ingredient.name))
    .filter((name) => name.length > 0)
    .slice(0, 12);
}

function findProtein(names: string[]): string | null {
  for (const protein of PROTEINS) {
    const pattern = new RegExp(`\\b${protein}\\b`, 'i');
    const hit = names.find((name) => pattern.test(name));
    if (hit) return hit;
  }
  return null;
}

function findMethod(recipe: IllustrationRecipe): string {
  const text = `${recipe.steps.join(' ')} ${recipe.title}`;
  return METHODS.find((method) => method.pattern.test(text))?.label ?? 'cooked';
}

export function illustrationSubject(recipe: IllustrationRecipe): IllustrationSubject {
  const names = ingredientNames(recipe);
  const protein = findProtein(names) ?? names[0] ?? (cleanName(recipe.title) || 'the finished dish');
  const visible = names
    .filter((name) => name.toLowerCase() !== protein.toLowerCase() && !STAPLES.has(name.toLowerCase()))
    .slice(0, 3);
  return { protein, method: findMethod(recipe), visible };
}

/** Fixed photographic style plus the protein, method, and a few visible foods from this recipe. */
export function buildIllustrationPrompt(recipe: IllustrationRecipe): string {
  const subject = illustrationSubject(recipe);
  const visible =
    subject.visible.length > 0
      ? `Also visible on the plate: ${subject.visible.join(', ')}.`
      : 'Show only the main food named above.';
  return [
    'Overhead food photograph of one finished plated meal on a ceramic plate.',
    'Natural daylight, no text, no labels, no watermark, no logo, no people, no hands.',
    `Cooking method: ${subject.method}.`,
    `Main protein: ${subject.protein}.`,
    visible,
    'Do not add foods that are not named here.',
  ].join(' ');
}
