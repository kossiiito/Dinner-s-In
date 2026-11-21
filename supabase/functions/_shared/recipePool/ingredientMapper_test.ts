import { assertEquals } from 'jsr:@std/assert@1';

import {
  AMBIGUITY_RULES,
  assignRoles,
  mapRecipeIngredients,
  normalizeKey,
  parseIngredientLine,
  PREPARATION_PHRASES,
  resolveIngredient,
  textAllergenScan,
  UNIT_LOOKUP,
  type AliasIndex,
  type IngredientCatalog,
  type MapperDeps,
  type MappedLineDraft,
} from './ingredientMapper.ts';
import type { IngredientAliasRow, IngredientRow, IngredientSlug } from './recipePool.types.ts';
import { massGrams } from './units.ts';

const slug = (value: string): IngredientSlug => value as IngredientSlug;

function ingredient(
  partial: Partial<IngredientRow> & Pick<IngredientRow, 'slug' | 'display_name' | 'default_role'>,
): IngredientRow {
  return {
    parent_slug: null,
    family_slug: partial.slug,
    depth: 0,
    category: 'other',
    allergen_groups: [],
    diet_conflicts: [],
    density_g_per_ml: null,
    grams_per_piece: null,
    is_active: true,
    ...partial,
  };
}

let aliasId = 1;

function alias(name: string, ingredientSlug: IngredientSlug, confidence = 1): IngredientAliasRow {
  aliasId += 1;
  return {
    id: aliasId,
    alias: name,
    ingredient_slug: ingredientSlug,
    locale: 'en-US',
    confidence,
    source: 'curated',
  };
}

function depsFor(
  ingredients: readonly IngredientRow[],
  aliases: readonly IngredientAliasRow[],
  fuzzy: AliasIndex['fuzzy'] = () => [],
  rng: () => number = () => 0,
): MapperDeps {
  const catalog: IngredientCatalog = {
    get: (key) => ingredients.find((item) => item.slug === key),
  };
  return {
    catalog,
    aliases: {
      exact: (key, locale) => aliases.find((item) => item.alias === key && item.locale === locale),
      fuzzy,
    },
    locale: 'en-US',
    textAllergenScan,
    rng,
  };
}

function map(text: string, deps: MapperDeps) {
  return mapRecipeIngredients([{ kind: 'raw', text }], deps);
}

Deno.test('lookup tables stay small', () => {
  assertEquals(Object.keys(UNIT_LOOKUP).length <= 48, true);
  assertEquals(PREPARATION_PHRASES.length <= 40, true);
  assertEquals(AMBIGUITY_RULES.length <= 40, true);
});

Deno.test('fractions: 1 1/2 cups all-purpose flour, sifted', () => {
  const flour = slug('all_purpose_flour');
  const deps = depsFor(
    [ingredient({ slug: flour, display_name: 'All-purpose flour', default_role: 'secondary', allergen_groups: ['gluten'] })],
    [alias('all purpose flour', flour)],
  );
  const parsed = parseIngredientLine({ kind: 'raw', text: '1 1/2 cups all-purpose flour, sifted' });
  assertEquals(parsed.quantity, { kind: 'exact', value: 1.5 });
  assertEquals(parsed.unit, 'cup');
  assertEquals(parsed.foodCore, 'all purpose flour');
  assertEquals(parsed.preparation, ['sifted']);
  assertEquals(parsed.parseConfidence, 1);

  const report = map('1 1/2 cups all-purpose flour, sifted', deps);
  assertEquals(report.lines[0].amount, 354.882);
  assertEquals(report.lines[0].unit, 'ml');
  assertEquals(report.lines[0].us_display_hint, 'cup');
  assertEquals(report.lines[0].mapping_method, 'exact');
  assertEquals(report.lines[0].mapping_confidence, 1);
  assertEquals(report.extraAllergenGroups, []);
  assertEquals(report.publicEligible, true);
  assertEquals(report.recipeConfidence, 1);
});

Deno.test('poultry: 2 boneless skinless chicken thighs', () => {
  const chicken = slug('chicken_thigh');
  const deps = depsFor(
    [ingredient({ slug: chicken, display_name: 'Chicken thigh', default_role: 'core', category: 'meat' })],
    [alias('chicken thigh', chicken)],
  );
  const parsed = parseIngredientLine({ kind: 'raw', text: '2 boneless skinless chicken thighs' });
  assertEquals(parsed.quantity, { kind: 'exact', value: 2 });
  assertEquals(parsed.unit, 'piece');
  assertEquals(parsed.foodCore, 'chicken thigh');
  assertEquals(parsed.preparation, ['boneless', 'skinless']);

  const report = map('2 boneless skinless chicken thighs', deps);
  assertEquals(report.lines[0].ingredient_slug, chicken);
  assertEquals(report.lines[0].mapping_method, 'exact');
  assertEquals(report.lines[0].amount, 2);
  assertEquals(report.lines[0].unit, 'piece');
  assertEquals(report.lines[0].us_display_hint, 'piece');
  assertEquals(report.lines[0].role, 'core');
  assertEquals(report.lines[0].preparation, 'boneless, skinless');
  assertEquals(report.publicEligible, true);
});

Deno.test('n-gram backoff maps chicken thigh fillet to chicken thigh', () => {
  const chicken = slug('chicken_thigh');
  const deps = depsFor(
    [ingredient({ slug: chicken, display_name: 'Chicken thigh', default_role: 'core', category: 'meat' })],
    [alias('chicken thigh', chicken)],
  );
  const report = map('1 boneless chicken thigh fillet', deps);
  assertEquals(report.lines[0].ingredient_slug, chicken);
  assertEquals(report.lines[0].mapping_method, 'alias');
  assertEquals(report.lines[0].mapping_confidence, 0.9);
  assertEquals(report.lines[0].preparation, 'boneless');
  assertEquals(report.publicEligible, true);
});

Deno.test('salt and pepper to taste stays one unmapped line', () => {
  const salt = slug('salt');
  const bell = slug('bell_pepper');
  const deps = depsFor(
    [
      ingredient({ slug: salt, display_name: 'Salt', default_role: 'staple' }),
      ingredient({ slug: bell, display_name: 'Bell pepper', default_role: 'secondary' }),
    ],
    [alias('salt', salt), alias('pepper', bell)],
  );
  const parsed = parseIngredientLine({ kind: 'raw', text: 'salt and pepper to taste' });
  assertEquals(parsed.isToTaste, true);
  assertEquals(parsed.quantity, null);
  assertEquals(parsed.unit, null);
  assertEquals(parsed.foodCore, 'salt and pepper');
  assertEquals(parsed.parseConfidence, 0.9);

  const report = map('salt and pepper to taste', deps);
  assertEquals(report.lines[0].ingredient_slug, null);
  assertEquals(report.lines[0].mapping_method, 'unmapped');
  assertEquals(report.lines[0].is_to_taste, true);
  assertEquals(report.lines[0].amount, null);
  assertEquals(report.lines[0].unit, null);
  assertEquals(report.lines[0].mapping_confidence, 0);
  assertEquals(report.blockers, [{ kind: 'unmapped', position: 0 }]);
  assertEquals(report.publicEligible, false);
  assertEquals(report.recipeConfidence, 0);
});

Deno.test('pepper with tsp is black pepper and a counted red pepper is bell pepper', () => {
  const black = slug('black_pepper');
  const bell = slug('bell_pepper');
  const deps = depsFor(
    [
      ingredient({ slug: black, display_name: 'Black pepper', default_role: 'spice' }),
      ingredient({ slug: bell, display_name: 'Bell pepper', default_role: 'secondary' }),
    ],
    [],
  );
  assertEquals(map('1 tsp pepper', deps).lines[0].ingredient_slug, black);
  assertEquals(map('1 tsp red pepper', deps).lines[0].ingredient_slug, black);
  assertEquals(map('2 red peppers', deps).lines[0].ingredient_slug, bell);
  assertEquals(map('2 red peppers', deps).lines[0].mapping_method, 'alias');
});

Deno.test('can: 1 (15-oz) can black beans, drained', () => {
  const beans = slug('black_bean');
  const deps = depsFor(
    [ingredient({ slug: beans, display_name: 'Black beans', default_role: 'secondary' })],
    [alias('black bean', beans)],
  );
  const parsed = parseIngredientLine({ kind: 'raw', text: '1 (15-oz) can black beans, drained' });
  assertEquals(parsed.quantity, { kind: 'exact', value: 1 });
  assertEquals(parsed.unit, 'can');
  assertEquals(parsed.canSizeOz, 15);
  assertEquals(parsed.foodCore, 'black bean');
  assertEquals(parsed.preparation, ['drained']);

  const report = map('1 (15-oz) can black beans, drained', deps);
  assertEquals(report.lines[0].amount, 425.243);
  assertEquals(report.lines[0].unit, 'g');
  assertEquals(report.lines[0].ingredient_slug, beans);
  assertEquals(report.publicEligible, true);
});

Deno.test('8 oz milk is fluid ounces and 8 oz meat stays weight', () => {
  const milk = slug('milk');
  const chicken = slug('chicken_thigh');
  const deps = depsFor(
    [
      ingredient({
        slug: milk,
        display_name: 'Milk',
        default_role: 'secondary',
        category: 'liquid',
        density_g_per_ml: 1.03,
        allergen_groups: ['dairy'],
      }),
      ingredient({
        slug: chicken,
        display_name: 'Chicken thigh',
        default_role: 'core',
        category: 'meat',
        density_g_per_ml: 1.05,
      }),
    ],
    [alias('milk', milk), alias('chicken thigh', chicken)],
  );

  const raw = map('8 oz milk', deps);
  assertEquals(parseIngredientLine({ kind: 'raw', text: '8 oz milk' }).unit, 'oz');
  assertEquals(raw.lines[0].us_display_hint, 'fl_oz');
  assertEquals(raw.lines[0].unit, 'ml');
  assertEquals(raw.lines[0].amount, 236.592);
  assertEquals(raw.publicEligible, true);

  const structured = mapRecipeIngredients(
    [{ kind: 'structured', name: 'milk', amount: 8, unit: 'oz', notes: null }],
    deps,
  );
  assertEquals(structured.lines[0].us_display_hint, 'fl_oz');
  assertEquals(structured.lines[0].amount, 236.592);

  const meat = map('8 oz chicken thigh', deps);
  assertEquals(meat.lines[0].us_display_hint, 'oz');
  assertEquals(meat.lines[0].unit, 'g');
  assertEquals(meat.lines[0].amount, 226.796);
});

Deno.test('almond milk mapped to milk keeps tree nuts', () => {
  const milk = slug('milk');
  const deps = depsFor(
    [
      ingredient({
        slug: milk,
        display_name: 'Milk',
        default_role: 'secondary',
        category: 'liquid',
        density_g_per_ml: 1.03,
        allergen_groups: ['dairy'],
      }),
    ],
    [alias('almond milk', milk)],
  );
  assertEquals(textAllergenScan('1 cup almond milk'), ['tree_nuts']);
  const report = map('1 cup almond milk', deps);
  assertEquals(report.lines[0].ingredient_slug, milk);
  assertEquals(report.lines[0].mapping_method, 'exact');
  assertEquals(report.lines[0].mapping_confidence, 1);
  assertEquals(report.extraAllergenGroups, ['tree_nuts']);
  assertEquals(report.blockers, [{ kind: 'allergen_mismatch', position: 0, groups: ['tree_nuts'] }]);
  assertEquals(report.publicEligible, false);
});

Deno.test('heirloom tomato resolves by hierarchy and is not public', () => {
  const tomato = slug('tomato');
  const nightshade = slug('nightshade');
  const deps = depsFor(
    [
      ingredient({
        slug: tomato,
        display_name: 'Tomato',
        default_role: 'secondary',
        parent_slug: nightshade,
        family_slug: nightshade,
        depth: 1,
      }),
    ],
    [alias('tomato', tomato, 1)],
  );
  const parsed = parseIngredientLine({ kind: 'raw', text: '2 heirloom tomatoes' });
  assertEquals(parsed.foodCore, 'heirloom tomato');
  const resolved = resolveIngredient(parsed, deps);
  assertEquals(resolved.method, 'hierarchy');
  assertEquals(resolved.slug, tomato);
  assertEquals(resolved.resolveConfidence, 0.8);

  const report = map('2 heirloom tomatoes', deps);
  assertEquals(report.lines[0].ingredient_slug, tomato);
  assertEquals(report.lines[0].mapping_method, 'hierarchy');
  assertEquals(report.lines[0].mapping_confidence, 0.8);
  assertEquals(report.recipeConfidence, 0.8);
  assertEquals(report.blockers, [{ kind: 'low_confidence', position: 0, confidence: 0.8 }]);
  assertEquals(report.publicEligible, false);
});

Deno.test('a fuzzy paprika typo is never public even when spice confidence clears 0.6', () => {
  const paprika = slug('paprika');
  const row = alias('paprika', paprika);
  let rngCalls = 0;
  const deps = depsFor(
    [ingredient({ slug: paprika, display_name: 'Paprika', default_role: 'spice' })],
    [row],
    (key) => {
      if (key === 'paprikaa') return [{ row, similarity: 0.8 }];
      if (key === 'papriika') return [{ row, similarity: 0.54 }];
      if (key === 'paprikaaa') return [{ row, similarity: 0.55 }];
      return [];
    },
    () => {
      rngCalls += 1;
      return 0;
    },
  );

  const typo = map('1 tsp paprikaa', deps);
  assertEquals(typo.lines[0].mapping_method, 'fuzzy');
  assertEquals(typo.lines[0].ingredient_slug, paprika);
  assertEquals(typo.lines[0].mapping_confidence, 0.64);
  assertEquals(typo.lines[0].role, 'spice');
  assertEquals(typo.blockers, [{ kind: 'fuzzy_match', position: 0 }]);
  assertEquals(typo.publicEligible, false);
  assertEquals(rngCalls, 0);

  const below = map('1 tsp papriika', deps);
  assertEquals(below.lines[0].mapping_method, 'unmapped');
  assertEquals(below.blockers.some((blocker) => blocker.kind === 'fuzzy_match'), false);

  const edge = map('1 tsp paprikaaa', deps);
  assertEquals(edge.lines[0].mapping_method, 'fuzzy');
  assertEquals(edge.lines[0].mapping_confidence, 0.44);
  assertEquals(edge.blockers, [{ kind: 'fuzzy_match', position: 0 }]);
  assertEquals(edge.publicEligible, false);
});

Deno.test('equal fuzzy scores use the injected rng', () => {
  const left = slug('paprika');
  const right = slug('cayenne');
  const leftRow = alias('paprika', left);
  const rightRow = alias('cayenne', right);
  const ingredients = [
    ingredient({ slug: left, display_name: 'Paprika', default_role: 'spice' }),
    ingredient({ slug: right, display_name: 'Cayenne', default_role: 'spice' }),
  ];
  const fuzzy = () => [
    { row: leftRow, similarity: 0.8 },
    { row: rightRow, similarity: 0.8 },
  ];
  const keepFirst = map('1 tsp paprikaa', depsFor(ingredients, [leftRow, rightRow], fuzzy, () => 0));
  const takeSecond = map('1 tsp paprikaa', depsFor(ingredients, [leftRow, rightRow], fuzzy, () => 0.5));
  assertEquals(keepFirst.lines[0].ingredient_slug, left);
  assertEquals(takeSecond.lines[0].ingredient_slug, right);
});

Deno.test('block and stalks stay exact piece units', () => {
  const tofu = slug('tofu');
  const celery = slug('celery');
  const deps = depsFor(
    [
      ingredient({ slug: tofu, display_name: 'Tofu', default_role: 'core', allergen_groups: ['soy'] }),
      ingredient({ slug: celery, display_name: 'Celery', default_role: 'secondary', allergen_groups: ['celery'] }),
    ],
    [alias('tofu', tofu), alias('celery', celery)],
  );
  const block = parseIngredientLine({ kind: 'raw', text: '1 block tofu' });
  assertEquals(block.unit, 'piece');
  assertEquals(block.foodCore, 'tofu');
  const stalks = parseIngredientLine({ kind: 'raw', text: '2 stalks celery' });
  assertEquals(stalks.unit, 'piece');
  assertEquals(stalks.foodCore, 'celery');

  const tofuReport = map('1 block tofu', deps);
  assertEquals(tofuReport.lines[0].mapping_method, 'exact');
  assertEquals(tofuReport.lines[0].mapping_confidence, 1);
  assertEquals(tofuReport.publicEligible, true);

  const celeryReport = map('2 stalks celery', deps);
  assertEquals(celeryReport.lines[0].mapping_method, 'exact');
  assertEquals(celeryReport.lines[0].mapping_confidence, 1);
  assertEquals(celeryReport.publicEligible, true);
});

Deno.test('range: 1-2 cloves garlic stores the midpoint', () => {
  const garlic = slug('garlic');
  const deps = depsFor(
    [ingredient({ slug: garlic, display_name: 'Garlic', default_role: 'aromatic', grams_per_piece: 4 })],
    [alias('garlic', garlic)],
  );
  const parsed = parseIngredientLine({ kind: 'raw', text: '1-2 cloves garlic' });
  assertEquals(parsed.quantity, { kind: 'range', min: 1, max: 2 });
  assertEquals(parsed.unit, 'clove');
  assertEquals(parsed.foodCore, 'garlic');

  const report = map('1-2 cloves garlic', deps);
  assertEquals(report.lines[0].amount, 1.5);
  assertEquals(report.lines[0].unit, 'piece');
  assertEquals(report.lines[0].is_to_taste, false);
  assertEquals(report.lines[0].ingredient_slug, garlic);
});

Deno.test('an aromatic over 25% of non-staple mass becomes core', () => {
  const salt = slug('salt');
  const onion = slug('onion');
  const carrot = slug('carrot');
  const chicken = slug('chicken_thigh');
  const deps = depsFor(
    [
      ingredient({ slug: salt, display_name: 'Salt', default_role: 'staple' }),
      ingredient({ slug: onion, display_name: 'Onion', default_role: 'aromatic' }),
      ingredient({ slug: carrot, display_name: 'Carrot', default_role: 'secondary' }),
      ingredient({ slug: chicken, display_name: 'Chicken thigh', default_role: 'core', category: 'meat' }),
    ],
    [
      alias('salt', salt),
      alias('onion', onion),
      alias('carrot', carrot),
      alias('chicken thigh', chicken),
    ],
  );

  const promoted = mapRecipeIngredients(
    [
      { kind: 'raw', text: '900 g salt' },
      { kind: 'raw', text: '26 g onion' },
      { kind: 'raw', text: '74 g carrot' },
    ],
    deps,
  );
  assertEquals(
    promoted.lines.map((line) => line.role),
    ['staple', 'core', 'core'],
  );
  assertEquals(promoted.publicEligible, true);

  const boundary = mapRecipeIngredients(
    [
      { kind: 'raw', text: '1 g salt' },
      { kind: 'raw', text: '25 g onion' },
      { kind: 'raw', text: '75 g carrot' },
    ],
    deps,
  );
  assertEquals(
    boundary.lines.map((line) => line.role),
    ['staple', 'aromatic', 'core'],
  );

  const protein = mapRecipeIngredients(
    [
      { kind: 'raw', text: '30 g chicken thigh' },
      { kind: 'raw', text: '300 g carrot' },
    ],
    deps,
  );
  assertEquals(
    protein.lines.map((line) => line.role),
    ['core', 'core'],
  );

  const optional = mapRecipeIngredients(
    [
      { kind: 'raw', text: '500 g chicken thigh, optional' },
      { kind: 'raw', text: '100 g carrot' },
    ],
    deps,
  );
  assertEquals(optional.lines[0].is_optional, true);
  assertEquals(
    optional.lines.map((line) => line.role),
    ['secondary', 'core'],
  );
});

Deno.test('singular foods, case-sensitive spoons, sticks, and piece mass', () => {
  assertEquals(normalizeKey('asparagus'), 'asparagus');
  assertEquals(normalizeKey('hummus'), 'hummus');
  assertEquals(normalizeKey('molasses'), 'molasses');
  assertEquals(normalizeKey('tomatoes'), 'tomato');
  assertEquals(normalizeKey('chicken thighs'), 'chicken thigh');

  assertEquals(parseIngredientLine({ kind: 'raw', text: '2 T butter' }).unit, 'tbsp');
  assertEquals(parseIngredientLine({ kind: 'raw', text: '2 t salt' }).unit, 'tsp');

  const butter = slug('butter');
  const cinnamon = slug('cinnamon');
  const chicken = slug('chicken_thigh');
  const deps = depsFor(
    [
      ingredient({
        slug: butter,
        display_name: 'Butter',
        default_role: 'staple',
        category: 'dairy',
        allergen_groups: ['dairy'],
      }),
      ingredient({ slug: cinnamon, display_name: 'Cinnamon', default_role: 'spice' }),
      ingredient({
        slug: chicken,
        display_name: 'Chicken thigh',
        default_role: 'core',
        grams_per_piece: 100,
      }),
    ],
    [alias('butter', butter), alias('cinnamon', cinnamon), alias('chicken thigh', chicken)],
  );
  assertEquals(map('1 stick butter', deps).lines[0].amount, 113);
  assertEquals(map('1 stick butter', deps).lines[0].unit, 'g');
  assertEquals(map('1 stick cinnamon', deps).lines[0].unit, 'piece');
  assertEquals(map('1 stick cinnamon', deps).lines[0].amount, 1);

  const large = parseIngredientLine({ kind: 'raw', text: '2 large chicken thighs' });
  const small = parseIngredientLine({ kind: 'raw', text: '2 small chicken thighs' });
  const chickenRow = ingredient({
    slug: chicken,
    display_name: 'Chicken thigh',
    default_role: 'core',
    grams_per_piece: 100,
  });
  assertEquals(large.sizeModifier, 'large');
  assertEquals(large.foodCore, 'chicken thigh');
  assertEquals(massGrams(large, chickenRow), 250);
  assertEquals(massGrams(small, chickenRow), 150);
});

Deno.test('assignRoles reads the same masses as the report', () => {
  const onion = slug('onion');
  const catalog: IngredientCatalog = {
    get: (key) =>
      key === onion
        ? ingredient({ slug: onion, display_name: 'Onion', default_role: 'aromatic' })
        : undefined,
  };
  const line = parseIngredientLine({ kind: 'raw', text: '400 g onion' });
  const drafts: MappedLineDraft[] = [
    { line, slug: onion, method: 'exact', resolveConfidence: 1 },
  ];
  assertEquals(assignRoles(drafts, catalog), ['core']);
});
