import { assertEquals } from 'jsr:@std/assert@1';

import { filterSafePantry, mergeStoredRestrictions, pantrySafetyPrompt, parsePantryIngredients } from './safePantry.ts';

Deno.test('dairy removes milk and a dairy-category item', () => {
  const result = filterSafePantry(
    [
      { name: 'Milk' },
      { name: 'Feta', category: 'dairy' },
      { name: 'Tomato', category: 'produce' },
    ],
    ['Dairy'],
  );
  assertEquals(
    result.safe.map((item) => item.name),
    ['Tomato'],
  );
  assertEquals(
    result.excluded.map((item) => item.name),
    ['Milk', 'Feta'],
  );
});

Deno.test('eggs does not remove eggplant', () => {
  const result = filterSafePantry([{ name: 'Eggplant' }, { name: 'Eggs' }], ['eggs']);
  assertEquals(
    result.safe.map((item) => item.name),
    ['Eggplant'],
  );
});

Deno.test('a dislike removes a pantry item that contains the term', () => {
  const result = filterSafePantry([{ name: 'Fresh cilantro' }, { name: 'Tomato' }], ['Cilantro']);
  assertEquals(
    result.safe.map((item) => item.name),
    ['Tomato'],
  );
});

Deno.test('nuts remove cashews and leave coconut', () => {
  const result = filterSafePantry([{ name: 'Cashews' }, { name: 'Coconut oil' }], ['nuts']);
  assertEquals(
    result.safe.map((item) => item.name),
    ['Coconut oil'],
  );
});

Deno.test('empty restrictions keep the whole pantry', () => {
  const items = [{ name: 'Milk' }, { name: 'Rice' }];
  const result = filterSafePantry(items, []);
  assertEquals(result.safe, items);
  assertEquals(result.excluded, []);
});

Deno.test('parsePantryIngredients accepts names and categorized objects', () => {
  assertEquals(parsePantryIngredients(['  Eggs ', { name: 'Feta', category: ' dairy ' }, { name: ' ' }]), [
    { name: 'Eggs' },
    { name: 'Feta', category: 'dairy' },
  ]);
});

const DAIRY_FOODS = [
  { name: 'Cheddar' },
  { name: 'Paneer' },
  { name: 'Ghee' },
  { name: 'Parmesan' },
  { name: 'Mozzarella' },
  { name: 'Buttermilk' },
  { name: 'Butternut squash' },
  { name: 'Eggplant' },
];

function excludedNames(items: { name: string }[], restrictions: string[]): string[] {
  return filterSafePantry(items, restrictions).excluded.map((item) => item.name);
}

function safeNames(items: { name: string }[], restrictions: string[]): string[] {
  return filterSafePantry(items, restrictions).safe.map((item) => item.name);
}

Deno.test('dairy and milk exclude cheeses and leave squash and eggplant', () => {
  for (const restriction of ['Dairy', 'Milk']) {
    assertEquals(excludedNames(DAIRY_FOODS, [restriction]), [
      'Cheddar',
      'Paneer',
      'Ghee',
      'Parmesan',
      'Mozzarella',
      'Buttermilk',
    ]);
    assertEquals(safeNames(DAIRY_FOODS, [restriction]), ['Butternut squash', 'Eggplant']);
  }
});

Deno.test('tree nuts and nuts exclude pecans and pistachios and leave coconut', () => {
  const items = [{ name: 'Pecans' }, { name: 'Pistachios' }, { name: 'Coconut' }];
  for (const restriction of ['Tree nuts', 'nuts']) {
    assertEquals(excludedNames(items, [restriction]), ['Pecans', 'Pistachios']);
    assertEquals(safeNames(items, [restriction]), ['Coconut']);
  }
});

Deno.test('peanuts alone leave pecans safe', () => {
  assertEquals(safeNames([{ name: 'Pecans' }], ['Peanuts']), ['Pecans']);
});

Deno.test('wheat and gluten exclude bread, flour, and pasta', () => {
  const items = [{ name: 'Bread' }, { name: 'Flour' }, { name: 'Pasta' }, { name: 'Rice' }];
  for (const restriction of ['Wheat', 'Gluten']) {
    assertEquals(excludedNames(items, [restriction]), ['Bread', 'Flour', 'Pasta']);
    assertEquals(safeNames(items, [restriction]), ['Rice']);
  }
});

Deno.test('soy excludes tofu, edamame, and soy sauce', () => {
  const items = [{ name: 'Tofu' }, { name: 'Edamame' }, { name: 'Soy sauce' }, { name: 'Rice' }];
  assertEquals(excludedNames(items, ['Soy']), ['Tofu', 'Edamame', 'Soy sauce']);
  assertEquals(safeNames(items, ['Soy']), ['Rice']);
});

Deno.test('shellfish excludes shrimp and leaves salmon', () => {
  const items = [{ name: 'Shrimp' }, { name: 'Salmon' }];
  assertEquals(excludedNames(items, ['Shellfish']), ['Shrimp']);
  assertEquals(safeNames(items, ['Shellfish']), ['Salmon']);
});

Deno.test('fish excludes salmon and leaves shrimp', () => {
  const items = [{ name: 'Shrimp' }, { name: 'Salmon' }];
  assertEquals(excludedNames(items, ['Fish']), ['Salmon']);
  assertEquals(safeNames(items, ['Fish']), ['Shrimp']);
});

Deno.test('mergeStoredRestrictions unions the row and keeps body when the row is missing', () => {
  assertEquals(
    mergeStoredRestrictions(
      { allergens: [], diet: [] },
      { ok: true, row: { allergens: ['Peanuts'], diet_tags: ['vegan'] } },
    ),
    { allergens: ['Peanuts'], diet: ['vegan'] },
  );
  assertEquals(
    mergeStoredRestrictions({ allergens: ['Dairy'], diet: ['vegetarian'] }, { ok: true, row: null }),
    { allergens: ['Dairy'], diet: ['vegetarian'] },
  );
});

Deno.test('mergeStoredRestrictions throws when the preferences row cannot be read', () => {
  let thrown = false;
  try {
    mergeStoredRestrictions({ allergens: ['Dairy'], diet: [] }, { ok: false });
  } catch (error) {
    thrown = error instanceof Error && error.message === 'PREFERENCES_UNAVAILABLE';
  }
  assertEquals(thrown, true);
});

Deno.test('pantry_only prompt keeps the dietary directive and strict pantry guard', () => {
  const prompt = pantrySafetyPrompt('pantry_only', ['dairy']);
  assertEquals(prompt.includes('CRITICAL DIETARY SAFETY DIRECTIVE'), true);
  assertEquals(prompt.includes('Strict Pantry Mode'), true);
});

Deno.test('pantry_only excludes paneer when dairy is only on the stored row', () => {
  const merged = mergeStoredRestrictions(
    { allergens: [], diet: [] },
    { ok: true, row: { allergens: ['Dairy'], diet_tags: [] } },
  );
  const filtered = filterSafePantry([{ name: 'Paneer' }], merged.allergens);
  assertEquals(filtered.safe, []);
  assertEquals(
    filtered.excluded.map((item) => item.name),
    ['Paneer'],
  );
  const prompt = pantrySafetyPrompt('pantry_only', merged.allergens);
  assertEquals(prompt.includes('CRITICAL DIETARY SAFETY DIRECTIVE'), true);
  assertEquals(prompt.includes('Strict Pantry Mode'), true);
});
