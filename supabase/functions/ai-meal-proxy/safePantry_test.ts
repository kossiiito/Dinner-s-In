import { assertEquals } from 'jsr:@std/assert@1';

import {
  boundedRequestStrings,
  findAllergenViolations,
  PayloadTooLargeError,
  requestExcludedIngredients,
  filterSafePantry,
  mergeStoredRestrictions,
  pantrySafetyPrompt,
  parsePantryIngredients,
} from './safePantry.ts';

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

Deno.test('parsePantryIngredients rejects 201 items and a 100-character name', () => {
  const items = Array.from({ length: 201 }, (_, index) => `item ${index}`);
  assertEquals(parsePantryIngredients(items), null);
  assertEquals(parsePantryIngredients(items.slice(0, 200))?.length, 200);
  const longName = 'n'.repeat(100);
  assertEquals(parsePantryIngredients([longName]), null);
  assertEquals(parsePantryIngredients(['Rice', longName]), null);
  assertEquals(parsePantryIngredients(['n'.repeat(80)]), [{ name: 'n'.repeat(80) }]);
  assertEquals(
    parsePantryIngredients([{ name: 'Rice', aliases: ['a', 'b', 'c', 'd', 'e', 'f'] }]),
    null,
  );
  assertEquals(parsePantryIngredients([{ name: 'Rice', aliases: ['a'.repeat(41)] }]), null);
  assertEquals(parsePantryIngredients([{ name: 'Rice', aliases: ['a'.repeat(40)] }]), [
    { name: 'Rice', aliases: ['a'.repeat(40)] },
  ]);
});

Deno.test('boundedRequestStrings rejects 41 strings or a 41-character string', () => {
  const forty = Array.from({ length: 40 }, (_, index) => `a${index}`);
  assertEquals(boundedRequestStrings(forty)?.length, 40);
  assertEquals(boundedRequestStrings([...forty, 'extra']), null);
  assertEquals(boundedRequestStrings(['a'.repeat(41)]), null);
  assertEquals(boundedRequestStrings(['a'.repeat(40)]), ['a'.repeat(40)]);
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

Deno.test('inflected and compound forms of 5+ letter terms match on the server', () => {
  const cases: Array<[string, string]> = [
    ['Gluten', 'Breadcrumbs'],
    ['Fish', 'Anchovies'],
    ['Dairy', 'млякото'],
    ['Eggs', 'яйцата'],
    ['Shellfish', 'скаридите'],
    ['Tree nuts', 'орехите'],
    ['глутен', 'хляб'],
    ['ядки', 'бадеми'],
    ['Fish', 'аншоа'],
    ['Gluten', 'Rolled oats'],
    ['Dairy', 'Mascarpone'],
    ['Gluten', 'Овесено мляко'],
    ['Gluten', 'овесена каша'],
    ['Gluten', 'Breaded chicken'],
  ];
  for (const [restriction, text] of cases) {
    assertEquals(findAllergenViolations([text], [restriction]), [`${restriction} → ${text}`], text);
  }
});

Deno.test('suffix matching adds no false positives on the server', () => {
  const cases: Array<[string, string]> = [
    ['Dairy', 'Butternut squash'],
    ['Eggs', 'Eggplant'],
    ['Tree nuts', 'Coconut'],
    ['Gluten', 'Breadfruit'],
    ['Dairy', 'маслини'],
    ['Fish', 'Тонове'],
    ['Beer', 'Bread'],
  ];
  for (const [restriction, text] of cases) {
    assertEquals(findAllergenViolations([text], [restriction]), [], text);
  }
});

Deno.test('requestExcludedIngredients merges body and family-profile exclusions', () => {
  assertEquals(requestExcludedIngredients(['Cilantro'], ['Olives', 'cilantro']), ['cilantro', 'olives']);
  assertEquals(requestExcludedIngredients(undefined, ['Olives']), ['olives']);
  assertEquals(requestExcludedIngredients(['Olives'], 'not a list'), ['olives']);
  assertEquals(requestExcludedIngredients(undefined, undefined), []);
  assertEquals(requestExcludedIngredients([], ['  ']), []);
});

Deno.test('requestExcludedIngredients rejects an oversized family-profile list', () => {
  const tooMany = Array.from({ length: 41 }, (_, index) => `item${index}`);
  let thrown: unknown = null;
  try {
    requestExcludedIngredients([], tooMany);
  } catch (error) {
    thrown = error;
  }
  assertEquals(thrown instanceof PayloadTooLargeError, true);
});
