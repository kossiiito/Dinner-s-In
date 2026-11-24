import { assertEquals } from 'jsr:@std/assert@1';

import { buildIngredientCatalog } from './ingredientCatalogDb.ts';
import { poolQaReasons, type PoolQaInput } from './poolQa.ts';
import type { IngredientRow, IngredientSlug, RecipeIngredientInsert } from './recipePool.types.ts';

const slug = (value: string): IngredientSlug => value as IngredientSlug;

function ingredient(value: string, allergens: IngredientRow['allergen_groups'] = []): IngredientRow {
  return {
    slug: slug(value),
    display_name: value,
    parent_slug: null,
    family_slug: slug(value),
    depth: 0,
    category: 'other',
    default_role: 'core',
    allergen_groups: allergens,
    diet_conflicts: [],
    density_g_per_ml: null,
    grams_per_piece: null,
    is_active: true,
  };
}

const catalog = buildIngredientCatalog([
  ingredient('spaghetti', ['gluten']),
  ingredient('tomato'),
  ingredient('salt'),
  ingredient('parmesan', ['dairy']),
]);

function line(position: number, value: string, role: RecipeIngredientInsert['role'], raw = value): RecipeIngredientInsert {
  return {
    position,
    raw_text: raw,
    display_name: value,
    ingredient_slug: slug(value),
    role,
    amount: 100,
    unit: 'g',
    is_to_taste: false,
    is_optional: false,
    preparation: null,
    us_display_hint: null,
    mapping_method: 'exact',
    mapping_confidence: 0.95,
  };
}

function input(partial: Partial<PoolQaInput> = {}): PoolQaInput {
  return {
    title: 'Tomato spaghetti',
    steps: ['Boil the spaghetti.', 'Toss the spaghetti with tomato and salt.'],
    ingredientNames: ['spaghetti', 'tomato', 'salt'],
    lines: [line(0, 'spaghetti', 'core'), line(1, 'tomato', 'core'), line(2, 'salt', 'staple')],
    publicEligible: true,
    extraAllergenGroups: [],
    catalog,
    prior: [],
    moderation: 'clean',
    ...partial,
  };
}

Deno.test('a clean recipe has no QA reasons', () => {
  assertEquals(poolQaReasons(input()), []);
});

Deno.test('a mapping blocker fails QA', () => {
  assertEquals(poolQaReasons(input({ publicEligible: false })), ['mapping_blocker']);
});

Deno.test('core count must be between 1 and 6', () => {
  const saltOnly = { title: 'Salted water', steps: ['Salt the water.'], ingredientNames: ['salt'] };
  assertEquals(poolQaReasons(input({ ...saltOnly, lines: [line(0, 'salt', 'staple')] })), ['core_count']);
  const seven = [
    line(0, 'spaghetti', 'core'),
    ...Array.from({ length: 6 }, (_, index) => ({
      ...line(index + 1, 'tomato', 'core'),
      ingredient_slug: slug(`core_${index}`),
    })),
  ];
  assertEquals(poolQaReasons(input({ lines: seven })), ['core_count']);
});

Deno.test('spaghetti in the text without a gluten line fails allergen text QA', () => {
  const noPastaLine = [line(0, 'tomato', 'core'), line(1, 'salt', 'staple')];
  assertEquals(poolQaReasons(input({ lines: noPastaLine })), ['allergen_text_mismatch']);
});

Deno.test('an unused ingredient is a culinary violation', () => {
  assertEquals(
    poolQaReasons(input({ ingredientNames: ['spaghetti', 'tomato', 'salt', 'basil'] })),
    ['culinary_violation'],
  );
});

Deno.test('an allergen named only in the steps or title fails QA', () => {
  const steps = ['Boil the spaghetti.', 'Toss the spaghetti with tomato and salt.', 'Finish with sesame seeds.'];
  assertEquals(poolQaReasons(input({ steps })), ['allergen_text_mismatch']);
  assertEquals(poolQaReasons(input({ title: 'Peanut tomato spaghetti' })), ['allergen_text_mismatch']);
});

Deno.test('an allergen covered by a line or the extras passes', () => {
  const steps = ['Boil the spaghetti.', 'Toss the spaghetti with tomato and salt.', 'Finish with sesame seeds.'];
  assertEquals(poolQaReasons(input({ steps, extraAllergenGroups: ['sesame'] })), []);
  const cheesy = input({
    steps: ['Boil the spaghetti.', 'Toss the spaghetti with tomato, salt and parmesan cheese.'],
    ingredientNames: ['spaghetti', 'tomato', 'salt', 'parmesan'],
    lines: [line(0, 'spaghetti', 'core'), line(1, 'tomato', 'core'), line(2, 'salt', 'staple'), line(3, 'parmesan', 'secondary')],
  });
  assertEquals(poolQaReasons(cheesy), []);
});

Deno.test('contact details or a personal name fail QA', () => {
  const extra = (text: string) => input({ steps: ['Boil the spaghetti.', `Toss the spaghetti with tomato and salt. ${text}`] });
  assertEquals(poolQaReasons(extra('Ask maria@example.com.')), ['pii']);
  assertEquals(poolQaReasons(extra('Call +1 (555) 123-4567.')), ['pii']);
  assertEquals(poolQaReasons(extra('See https://example.com/x.')), ['pii']);
  assertEquals(poolQaReasons(extra('See www.example.com.')), ['pii']);
  assertEquals(poolQaReasons(extra('Follow @mariacooks.')), ['pii']);
  assertEquals(poolQaReasons(input({ title: "Maria's tomato spaghetti" })), ['pii']);
  assertEquals(poolQaReasons(input({ title: 'Maria’s tomato spaghetti' })), ['pii']);
  const raw = input({
    lines: [line(0, 'spaghetti', 'core', 'spaghetti from Ivan’s shop'), line(1, 'tomato', 'core'), line(2, 'salt', 'staple')],
  });
  assertEquals(poolQaReasons(raw), ['pii']);
});

Deno.test('culinary possessives and plain numbers are not PII', () => {
  assertEquals(poolQaReasons(input({ title: "Shepherd's tomato spaghetti" })), []);
  assertEquals(poolQaReasons(input({ title: "General Tso's tomato spaghetti" })), []);
  const timing = input({
    steps: ['Boil the spaghetti for 10-12 minutes at 100 C.', 'Toss the spaghetti with 2 tomato and 1 1/2 tsp salt.'],
  });
  assertEquals(poolQaReasons(timing), []);
});

Deno.test('a near duplicate of a public recipe fails QA', () => {
  const prior = [{ title: 'Quick tomato spaghetti', slugs: ['salt', 'spaghetti', 'tomato'] }];
  assertEquals(poolQaReasons(input({ prior })), ['near_duplicate']);
  const unrelated = [{ title: 'Rice bowl', slugs: ['salt', 'spaghetti', 'tomato'] }];
  assertEquals(poolQaReasons(input({ prior: unrelated })), []);
});

Deno.test('moderation flags and outages fail closed', () => {
  assertEquals(poolQaReasons(input({ moderation: 'flagged' })), ['moderation_flagged']);
  assertEquals(poolQaReasons(input({ moderation: 'unavailable' })), ['moderation_unavailable']);
});

Deno.test('reasons are listed once in a fixed order', () => {
  assertEquals(
    poolQaReasons(input({ publicEligible: false, moderation: 'unavailable', title: "Maria's tomato spaghetti" })),
    ['mapping_blocker', 'pii', 'moderation_unavailable'],
  );
});
