import { assertEquals } from 'jsr:@std/assert@1';

import { mapRecipeIngredients, textAllergenScan, type MappingBlocker } from './ingredientMapper.ts';
import { ALLERGEN_GROUPS, type AllergenGroup, type RecipeIngredientInsert } from './recipePool.types.ts';
import { seedMapperDeps } from './seedCatalog.ts';

const deps = seedMapperDeps();

interface Fixture {
  title: string;
  lines: readonly string[];
  expected: readonly AllergenGroup[];
}

const FIXTURES: readonly Fixture[] = [
  {
    title: 'Caesar salad',
    lines: ['2 cups romaine', '1/4 cup Caesar dressing', '1/4 cup grated parmesan', '1 cup croutons', '4 anchovy fillets'],
    expected: ['gluten', 'dairy', 'eggs', 'fish'],
  },
  {
    title: 'Pad thai',
    lines: ['8 oz rice noodles', '1 lb shrimp, peeled', '2 large eggs', '1 tbsp fish sauce', '1 cup peanuts', '2 tbsp soy sauce'],
    expected: ['peanuts', 'gluten', 'eggs', 'fish', 'shellfish', 'soy'],
  },
  {
    title: 'Pesto pasta',
    lines: ['8 oz pasta', '1/4 cup pesto', '1/4 cup grated parmesan'],
    expected: ['tree_nuts', 'gluten', 'dairy'],
  },
  {
    title: 'Green bean casserole',
    lines: ['1 lb green beans', '1 (10.5-oz) can cream of mushroom soup', '1 cup breadcrumbs'],
    expected: ['gluten', 'dairy'],
  },
  {
    title: 'Miso salmon',
    lines: ['1 lb salmon fillet', '1 tbsp miso'],
    expected: ['fish', 'soy'],
  },
  {
    title: 'Tahini chickpeas',
    lines: ['1 (15-oz) can chickpeas, rinsed', '2 tbsp tahini'],
    expected: ['sesame'],
  },
  {
    title: 'Hoisin tofu',
    lines: ['1 lb tofu', '2 tbsp hoisin sauce'],
    expected: ['gluten', 'soy'],
  },
  {
    title: 'Wine chicken',
    lines: ['2 chicken breasts', '1/2 cup wine'],
    expected: ['sulfites'],
  },
  {
    title: 'Mustard pork chops',
    lines: ['4 pork chops', '1 tsp mustard'],
    expected: ['mustard'],
  },
  {
    title: 'Tuna salad',
    lines: ['2 (5-oz) cans tuna, drained', '1 cup celery', '1/2 cup mayonnaise'],
    expected: ['eggs', 'fish', 'celery'],
  },
  {
    title: 'Sesame tofu',
    lines: ['1 lb tofu', '1 tsp sesame oil'],
    expected: ['soy', 'sesame'],
  },
  {
    title: 'Walnut salad',
    lines: ['2 cups romaine', '1/4 cup walnuts', '1/4 cup grated parmesan'],
    expected: ['tree_nuts', 'dairy'],
  },
  {
    title: 'Egg noodle soup',
    lines: ['8 oz egg noodles', '2 cups chicken broth'],
    expected: ['gluten', 'eggs'],
  },
  {
    title: 'Shrimp scampi',
    lines: ['1 lb shrimp, peeled', '1 stick butter, softened', '3 cloves garlic, minced'],
    expected: ['dairy', 'shellfish'],
  },
  {
    title: 'Pita breakfast',
    lines: ['2 pita', '2 large eggs', '1 cup milk'],
    expected: ['gluten', 'dairy', 'eggs'],
  },
  {
    title: 'Chicken mushroom casserole',
    lines: ['2 chicken breasts', '1 cup cream of chicken soup'],
    expected: ['gluten', 'dairy'],
  },
  {
    title: 'Pine nut spaghetti',
    lines: ['8 oz spaghetti', '1 tbsp pine nuts'],
    expected: ['tree_nuts', 'gluten'],
  },
  {
    title: 'Soy edamame',
    lines: ['1 cup edamame', '2 tbsp soy sauce'],
    expected: ['gluten', 'soy'],
  },
  {
    title: 'Ghee rice',
    lines: ['1 cup white rice', '1 tbsp ghee'],
    expected: ['dairy'],
  },
  {
    title: 'Anchovy spaghetti',
    lines: ['8 oz spaghetti', '4 anchovy fillets', '1/4 cup grated parmesan'],
    expected: ['gluten', 'dairy', 'fish'],
  },
  {
    title: 'Worcestershire burgers',
    lines: ['1 lb ground beef', '1 tbsp Worcestershire sauce', '4 hamburger buns'],
    expected: ['gluten', 'fish'],
  },
  {
    title: 'Peanut sesame noodles',
    lines: ['8 oz rice noodles', '1 cup peanuts', '1 tbsp sesame seeds'],
    expected: ['peanuts', 'sesame'],
  },
  {
    title: 'Egg salad',
    lines: ['2 large eggs', '1/2 cup mayonnaise', '1 cup celery'],
    expected: ['eggs', 'celery'],
  },
  {
    title: 'Hoisin shrimp',
    lines: ['1 lb shrimp, peeled', '2 tbsp hoisin sauce'],
    expected: ['gluten', 'shellfish', 'soy'],
  },
  {
    title: 'Beer braise',
    lines: ['1 lb ground beef', '1 cup beer'],
    expected: ['gluten'],
  },
  {
    title: 'Teriyaki salmon',
    lines: ['1 lb salmon fillet', '2 tbsp teriyaki sauce'],
    expected: ['gluten', 'fish', 'soy'],
  },
  {
    title: 'Hummus pita',
    lines: ['2 pita', '1/2 cup hummus'],
    expected: ['gluten', 'sesame'],
  },
  {
    title: 'Feta cucumber',
    lines: ['1 cucumber', '4 oz feta'],
    expected: ['dairy'],
  },
  {
    title: 'Cheddar macaroni',
    lines: ['2 cups elbow macaroni', '1 cup shredded cheddar cheese', '1 cup milk'],
    expected: ['gluten', 'dairy'],
  },
  {
    title: 'Pesto shrimp',
    lines: ['1 lb shrimp, peeled', '1/4 cup pesto'],
    expected: ['tree_nuts', 'dairy', 'shellfish'],
  },
];

function publishedGroups(lines: readonly RecipeIngredientInsert[], extras: readonly AllergenGroup[]): AllergenGroup[] {
  const found = new Set<AllergenGroup>(extras);
  for (const line of lines) {
    if (!line.ingredient_slug) continue;
    const row = deps.catalog.get(line.ingredient_slug);
    if (!row) continue;
    for (const group of row.allergen_groups) found.add(group);
  }
  return ALLERGEN_GROUPS.filter((group) => found.has(group));
}

function coreCount(lines: readonly RecipeIngredientInsert[]): number {
  return new Set(lines.filter((line) => line.role === 'core' && line.ingredient_slug).map((line) => line.ingredient_slug)).size;
}

function mismatchGroups(blockers: readonly MappingBlocker[]): AllergenGroup[] {
  const found = new Set<AllergenGroup>();
  for (const blocker of blockers) {
    if (blocker.kind === 'allergen_mismatch') for (const group of blocker.groups) found.add(group);
  }
  return ALLERGEN_GROUPS.filter((group) => found.has(group));
}

Deno.test('publishable compound recipes keep the dictionary allergen groups', () => {
  assertEquals(FIXTURES.length, 30);
  const failures: string[] = [];
  for (const fixture of FIXTURES) {
    const report = mapRecipeIngredients(
      fixture.lines.map((text) => ({ kind: 'raw' as const, text })),
      deps,
    );
    if (!report.publicEligible) {
      failures.push(`${fixture.title} blocked ${report.blockers.map((blocker) => blocker.kind).join(',')}`);
    }
    const cores = coreCount(report.lines);
    if (cores < 1 || cores > 6) failures.push(`${fixture.title} cores ${cores}`);
    const wanted = ALLERGEN_GROUPS.filter((group) => fixture.expected.includes(group));
    if (wanted.length !== fixture.expected.length) failures.push(`${fixture.title} unknown expected group`);
    const actual = publishedGroups(report.lines, report.extraAllergenGroups);
    if (actual.join() !== wanted.join()) failures.push(`${fixture.title} groups ${actual.join()} != ${wanted.join()}`);
  }
  assertEquals(failures, []);
});

Deno.test('plant compounds and count units publish with dictionary allergens', () => {
  assertEquals(textAllergenScan('1/2 cup peanut butter').includes('dairy'), false);
  assertEquals(textAllergenScan('1 cup almond milk').includes('dairy'), false);
  assertEquals(textAllergenScan('1 cup coconut milk').includes('dairy'), false);
  assertEquals(textAllergenScan('1/2 cup almond flour').includes('gluten'), false);
  assertEquals(textAllergenScan('stir in the butter').includes('dairy'), true);
  assertEquals(textAllergenScan('whisk in the wheat flour').includes('gluten'), true);

  const lines: ReadonlyArray<{ text: string; slug: string; groups: readonly AllergenGroup[] }> = [
    { text: '1/2 cup peanut butter', slug: 'peanut_butter', groups: ['peanuts'] },
    { text: '1 cup almond milk', slug: 'almond_milk', groups: ['tree_nuts'] },
    { text: '1 cup coconut milk', slug: 'coconut_milk', groups: ['tree_nuts'] },
    { text: '1/2 cup almond flour', slug: 'almond_flour', groups: ['tree_nuts'] },
    { text: '1 tbsp oyster sauce', slug: 'oyster_sauce', groups: ['shellfish', 'molluscs'] },
    { text: '1 tbsp fish sauce', slug: 'fish_sauce', groups: ['fish'] },
    { text: '1 block tofu', slug: 'tofu', groups: ['soy'] },
    { text: '2 stalks celery', slug: 'celery', groups: ['celery'] },
  ];
  for (const line of lines) {
    const report = mapRecipeIngredients([{ kind: 'raw', text: line.text }], deps);
    assertEquals(report.publicEligible, true, `${line.text} ${report.blockers.map((blocker) => blocker.kind).join(',')}`);
    assertEquals(report.lines[0].ingredient_slug, line.slug, line.text);
    assertEquals(report.lines[0].mapping_method, 'exact', line.text);
    assertEquals(report.lines[0].mapping_confidence >= 0.95, true, line.text);
    const wanted = ALLERGEN_GROUPS.filter((group) => line.groups.includes(group));
    assertEquals(publishedGroups(report.lines, report.extraAllergenGroups), wanted, line.text);
  }
});

Deno.test('undeclared butter and wheat flour still block publish', () => {
  const blocked: ReadonlyArray<{ text: string; group: AllergenGroup }> = [
    { text: '1/2 cup peanut butter, plus butter', group: 'dairy' },
    { text: '1 cup chicken broth, cooked with butter', group: 'dairy' },
    { text: '2 tbsp olive oil, plus wheat flour', group: 'gluten' },
  ];
  for (const line of blocked) {
    const report = mapRecipeIngredients([{ kind: 'raw', text: line.text }], deps);
    assertEquals(report.publicEligible, false, line.text);
    assertEquals(mismatchGroups(report.blockers).includes(line.group), true, line.text);
  }
});
