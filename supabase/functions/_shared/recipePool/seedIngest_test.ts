import { assertEquals, assertRejects, assertThrows } from 'jsr:@std/assert@1';

import { seedMapperDeps } from './seedCatalog.ts';
import {
  CorpusLicenseError,
  buildSeedReport,
  evaluateSeedRecipes,
  isNearDuplicate,
  jaccard,
  parseSeedFile,
  type SeedDocument,
} from './seedIngest.ts';

const deps = seedMapperDeps();

function recipe(extra: Record<string, unknown> = {}) {
  return {
    title: 'Garlic pasta',
    servings: 2,
    steps: ['Boil the pasta.', 'Stir in the garlic and olive oil.'],
    ingredients: ['8 oz pasta', '3 cloves garlic, minced', '2 tbsp olive oil'],
    rating: 4.5,
    rating_count: 12,
    cuisine: 'Italian',
    meal_types: ['Dinner'],
    ...extra,
  };
}

function document(recipes: unknown[], license: string | null = 'CC0', attribution: string | null = null): SeedDocument {
  return { license, attribution, recipes };
}

Deno.test('a permissive recipe is accepted and the hash is stored', async () => {
  const plan = await evaluateSeedRecipes(document([recipe({ servings: 4.6, cuisine: 'italian' })]), deps);
  assertEquals(plan.rejected, []);
  assertEquals(plan.accepted.length, 1);
  assertEquals(plan.accepted[0].servings, 5);
  assertEquals(plan.accepted[0].cuisine, 'Italian');
  assertEquals(plan.accepted[0].mealTypes, ['dinner']);
  assertEquals(plan.accepted[0].contentHash.length, 64);
  assertEquals(plan.accepted[0].totalMinutes, null);
});

Deno.test('NC, ND, and unknown licenses abort the file', async () => {
  await assertRejects(
    () => evaluateSeedRecipes(document([recipe()], 'CC-BY-NC-4.0'), deps),
    CorpusLicenseError,
  );
  await assertRejects(
    () => evaluateSeedRecipes(document([recipe()], 'CC-BY-ND'), deps),
    CorpusLicenseError,
  );
  await assertRejects(
    () => evaluateSeedRecipes(document([recipe()], 'all rights reserved'), deps),
    CorpusLicenseError,
  );
});

Deno.test('CC-BY keeps the author on the source ref and rejects a missing author', async () => {
  const credited = await evaluateSeedRecipes(
    document([recipe({ id: 'ada-1' })], 'CC-BY-4.0', 'Ada Lovelace'),
    deps,
  );
  assertEquals(credited.accepted[0].sourceRef, 'ada-1 | Ada Lovelace');
  const missing = await evaluateSeedRecipes(document([recipe()], 'CC BY 4.0'), deps);
  assertEquals(missing.accepted, []);
  assertEquals(missing.rejected[0].reasons.includes('missing_attribution'), true);
});

Deno.test('invalid fields, a bad prior, and an unknown cuisine stay out of verified', async () => {
  const plan = await evaluateSeedRecipes(
    document([
      recipe({ title: 'No', rating_count: 0 }),
      recipe({ title: 'French toast bake', cuisine: 'French', meal_types: ['brunch'], rating: 8, rating_count: 4 }),
      recipe({ title: 'Long braise', total_minutes: 900 }),
      recipe({ title: 'Sweet dessert', meal_types: ['Dessert'], cuisine: 'American' }),
    ]),
    deps,
  );
    assertEquals(plan.rejected.map((item) => item.reasons), [
      ['invalid_title', 'missing_prior_data'],
      ['invalid_meal_type', 'invalid_prior'],
      ['invalid_total_minutes'],
    ]);
  assertEquals(plan.accepted.map((item) => item.title), ['Sweet dessert']);
  assertEquals(plan.accepted[0].cuisine, 'American');
  assertEquals(plan.accepted[0].mealTypes, ['dessert']);
  const report = buildSeedReport(plan.accepted, plan.rejected);
  assertEquals(report.cuisine, { American: 1 });
  assertEquals(report.rejected, 3);
});

Deno.test('duplicates, culinary misses, fuzzy lines, and staple-only recipes are not accepted', async () => {
  const same = recipe();
  const plan = await evaluateSeedRecipes(
    document([
      same,
      same,
      recipe({
        title: 'Homemade garlic pasta',
        steps: ['Boil the pasta well.', 'Stir in the garlic and olive oil.'],
      }),
      recipe({
        title: 'Quiet pasta',
        steps: ['Serve warm.'],
      }),
      recipe({
        title: 'Fuzzy paprika chicken',
        ingredients: ['2 chicken breasts', '1 tsp paprikaa'],
        steps: ['Cook the chicken breast with paprika and paprikaa.'],
      }),
      recipe({
        title: 'Salt and sugar oil',
        ingredients: ['1 tsp kosher salt', '2 tbsp olive oil', '1 cup sugar'],
        steps: ['Stir the salt, olive oil, and sugar.'],
      }),
    ]),
    deps,
  );
  assertEquals(plan.accepted.map((item) => item.title), ['Garlic pasta']);
  assertEquals(
    plan.rejected.map((item) => item.reasons),
    [['duplicate_hash'], ['near_duplicate'], ['rejected_culinary_violation'], ['mapping_blocker'], ['core_count']],
  );
});

Deno.test('JSONL uses the header license and invalid JSON fails', async () => {
  const text = `${JSON.stringify({ license: 'public domain' })}\n${JSON.stringify(recipe())}\n`;
  const plan = await evaluateSeedRecipes(parseSeedFile(text), deps);
  assertEquals(plan.accepted.length, 1);
  assertThrows(() => parseSeedFile('{'), Error, 'not valid JSON');
});

Deno.test('near duplicates need both a high jaccard and a shared word', () => {
  assertEquals(jaccard(['a', 'b'], ['b', 'a']), 1);
  assertEquals(jaccard([], []), 0);
  const slugs = ['pasta', 'garlic', 'olive_oil'];
  assertEquals(isNearDuplicate('Tomato bread', slugs, [{ title: 'Garlic pasta', slugs }]), false);
  assertEquals(isNearDuplicate('Easy garlic bake', slugs, [{ title: 'Garlic pasta', slugs }]), true);
});
