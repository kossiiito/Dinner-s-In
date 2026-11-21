import { assertAlmostEquals, assertEquals, assertRejects } from 'jsr:@std/assert@1';

import {
  CONFIG,
  matchCoverage,
  poolThreshold,
  rankCandidates,
  sampleBeta,
  scoreCandidates,
  seededRng,
  substitutionCredit,
  type RankCandidate,
  type RankPantryItem,
  type RankRecipeLine,
  type SubstitutionCatalog,
} from './poolRanking.ts';
import type { IngredientRole, IngredientSlug, RecipePoolId } from './recipePool.types.ts';

const slug = (value: string): IngredientSlug => value as IngredientSlug;
const recipeId = (value: string): RecipePoolId => value as RecipePoolId;

function catalog(rows: ReadonlyArray<[string, string | null, string]>): SubstitutionCatalog {
  const bySlug = new Map(rows.map(([id, parent, family]) => [id, { parent, family }]));
  return {
    get(id) {
      const row = bySlug.get(id);
      if (!row) return undefined;
      return {
        parent_slug: row.parent ? slug(row.parent) : null,
        family_slug: slug(row.family),
      };
    },
  };
}

const kitchen = catalog([
  ['chicken', null, 'chicken'],
  ['chicken_thigh', 'chicken', 'chicken'],
  ['chicken_breast', 'chicken', 'chicken'],
  ['rice', null, 'rice'],
  ['broccoli', null, 'broccoli'],
  ['onion', null, 'onion'],
  ['garlic', null, 'garlic'],
  ['soy_sauce', null, 'soy_sauce'],
  ['eggs', null, 'eggs'],
  ['ginger', null, 'ginger'],
  ['sesame_oil', null, 'sesame_oil'],
  ['salt', null, 'salt'],
]);

function item(id: string, days: number | null = null): RankPantryItem {
  return { slug: slug(id), familySlug: slug(id.includes('chicken') ? 'chicken' : id), daysUntilExpiry: days };
}

function line(id: string | null, role: IngredientRole, optional = false): RankRecipeLine {
  return { slug: id ? slug(id) : null, role, optional };
}

const stirFryPantry: RankPantryItem[] = [
  item('chicken_thigh', 2),
  item('rice'),
  item('broccoli'),
  item('onion'),
  item('garlic'),
  item('soy_sauce'),
  item('eggs'),
];

const stirFryLines: RankRecipeLine[] = [
  line('chicken', 'core'),
  line('broccoli', 'core'),
  line('rice', 'core'),
  line('garlic', 'aromatic'),
  line('soy_sauce', 'secondary'),
  line('ginger', 'aromatic'),
  line('sesame_oil', 'secondary'),
];

function candidate(
  id: string,
  status: 'probation' | 'verified',
  lines: readonly RankRecipeLine[],
  alpha = 2,
  beta = 3,
): RankCandidate {
  return { id: recipeId(id), status, alpha, beta, lines };
}

const certain = async () => 1;

Deno.test('stir fry coverage matches the worked example', () => {
  const covered = matchCoverage(stirFryPantry, stirFryLines, kitchen, false);
  assertAlmostEquals(covered.c, 0.833, 0.001);
  assertAlmostEquals(covered.m, 0.712, 0.001);
  assertAlmostEquals(covered.mPrime, 0.926, 0.001);

  const withoutExpiry = matchCoverage(
    stirFryPantry.map((entry) => ({ ...entry, daysUntilExpiry: null })),
    stirFryLines,
    kitchen,
    false,
  );
  assertAlmostEquals(withoutExpiry.mPrime, withoutExpiry.m, 1e-12);

  const useSoon = matchCoverage(stirFryPantry, stirFryLines, kitchen, true);
  assertEquals(useSoon.mPrime, 1);
});

Deno.test('substitution follows the parent chain and the family', () => {
  assertEquals(substitutionCredit(slug('rice'), slug('rice'), kitchen), 1);
  assertEquals(substitutionCredit(slug('chicken_thigh'), slug('chicken'), kitchen), 1);
  assertEquals(substitutionCredit(slug('chicken'), slug('chicken_thigh'), kitchen), 0.9);
  assertEquals(substitutionCredit(slug('chicken_thigh'), slug('chicken_breast'), kitchen), 0.8);
  assertEquals(substitutionCredit(slug('rice'), slug('broccoli'), kitchen), 0);
  assertEquals(substitutionCredit(slug('missing'), slug('rice'), kitchen), 0);
});

Deno.test('optional rows and zero weights stay out of the penalty', () => {
  const riceOnly = matchCoverage([item('rice')], [line('rice', 'core'), line('ginger', 'aromatic', true)], kitchen, false);
  assertEquals(riceOnly.c, 1);
  assertEquals(riceOnly.m, 1);

  const stapleMissing = matchCoverage(
    [item('rice')],
    [line('rice', 'core'), line('salt', 'staple')],
    kitchen,
    false,
  );
  assertEquals(stapleMissing.c, 1);
  assertEquals(stapleMissing.m, 1);

  const empty = matchCoverage([], [line('ginger', 'aromatic', true)], kitchen, false);
  assertEquals(empty.c, 0);
  assertEquals(empty.mPrime, 0);
});

Deno.test('an expiring pantry item that covers no row does not boost', () => {
  const lines = [line('rice', 'core'), line('ginger', 'aromatic')];
  const quiet = matchCoverage([item('rice')], lines, kitchen, false);
  const distracted = matchCoverage([item('rice'), item('onion', 0)], lines, kitchen, false);
  assertAlmostEquals(distracted.mPrime, quiet.mPrime, 1e-12);
  assertEquals(distracted.mPrime < distracted.m * (1 + CONFIG.expiryBeta), true);
});

Deno.test('two expiring matches still share one full boost', () => {
  const lines = [
    line('rice', 'core'),
    line('broccoli', 'core'),
    line('ginger', 'aromatic'),
    line('sesame_oil', 'secondary'),
  ];
  const coverage = matchCoverage([item('rice', 1), item('broccoli', 5)], lines, kitchen, false);
  assertAlmostEquals(coverage.mPrime, coverage.m * (1 + CONFIG.expiryBeta), 1e-12);
});

Deno.test('threshold uses the fixed AI anchor', () => {
  assertAlmostEquals(poolThreshold('free'), 0.3813, 0.0001);
  assertAlmostEquals(poolThreshold('premium'), 0.4113, 0.0001);
  assertEquals(poolThreshold('premium') > poolThreshold('free'), true);
});

Deno.test('rank keeps verified recipes and applies probation gates', async () => {
  const verified = candidate('00000000-0000-4000-8000-000000000001', 'verified', [line('rice', 'core')]);
  const strongProbation = candidate('00000000-0000-4000-8000-000000000002', 'probation', [line('rice', 'core')]);
  const weakProbation = candidate('00000000-0000-4000-8000-000000000003', 'probation', [
    line('rice', 'core'),
    line('ginger', 'core'),
    line('sesame_oil', 'core'),
  ]);
  const base = {
    pantry: [item('rice')],
    catalog: kitchen,
    useSoon: false,
    shownIds: new Set<string>(),
    tier: 'free' as const,
    rng: async () => 0.5,
    sampleQuality: certain,
  };

  const open = await rankCandidates({
    ...base,
    candidates: [weakProbation, strongProbation],
    contextEligible: true,
    explorationShare: 0,
  });
  assertEquals(open.decision, 'pool');
  assertEquals(open.best?.id, strongProbation.id);

  const tooWeak = await rankCandidates({
    ...base,
    candidates: [weakProbation],
    contextEligible: true,
    explorationShare: 0,
  });
  assertEquals(tooWeak.decision, 'pool_empty');

  const shareFull = await rankCandidates({
    ...base,
    candidates: [strongProbation],
    contextEligible: true,
    explorationShare: CONFIG.maxExplorationShare,
  });
  assertEquals(shareFull.decision, 'pool_empty');

  const unsafeContext = await rankCandidates({
    ...base,
    candidates: [strongProbation, verified],
    contextEligible: false,
    explorationShare: 0,
  });
  assertEquals(unsafeContext.best?.id, verified.id);

  const lowMatch = await rankCandidates({
    ...base,
    candidates: [candidate('00000000-0000-4000-8000-000000000004', 'verified', [line('ginger', 'core')])],
    contextEligible: true,
    explorationShare: 0,
  });
  assertEquals(lowMatch.decision, 'ai');
  assertEquals(lowMatch.best?.score, 0);
});

Deno.test('a recipe already shown in the session scores zero', async () => {
  const id = '00000000-0000-4000-8000-000000000005';
  const decision = await rankCandidates({
    pantry: [item('rice')],
    candidates: [candidate(id, 'verified', [line('rice', 'core')])],
    catalog: kitchen,
    useSoon: false,
    shownIds: new Set([id]),
    contextEligible: true,
    explorationShare: 0,
    tier: 'premium',
    rng: async () => 0.5,
    sampleQuality: certain,
  });
  assertEquals(decision.decision, 'ai');
  assertEquals(decision.best?.score, 0);
});

Deno.test('scoreCandidates keeps the recipe rankCandidates would serve', async () => {
  const first = candidate('00000000-0000-4000-8000-000000000011', 'verified', [line('rice', 'core')]);
  const second = candidate('00000000-0000-4000-8000-000000000012', 'probation', [line('ginger', 'core')]);
  const input = {
    pantry: [item('rice')],
    candidates: [second, first],
    catalog: kitchen,
    useSoon: false,
    shownIds: new Set<string>(),
    contextEligible: false,
    explorationShare: 0,
    rng: async () => 0.5,
    sampleQuality: certain,
  };
  const scored = await scoreCandidates(input);
  const ranked = await rankCandidates({ ...input, tier: 'free' });
  assertEquals(scored.map((candidate) => candidate.id), [first.id, second.id]);
  assertEquals(scored.find((candidate) => candidate.id === second.id)?.eligible, false);
  assertEquals(ranked.best?.id, first.id);
  assertEquals(ranked.best?.score, scored.find((candidate) => candidate.id === first.id)?.score);
});

Deno.test('seeded rng is deterministic and beta samples stay inside the mean', async () => {
  const left = await seededRng('pool-rank-1');
  const right = await seededRng('pool-rank-1');
  for (let index = 0; index < 5; index += 1) {
    assertEquals(await left(), await right());
  }
  const other = await seededRng('pool-rank-2');
  const first = await (await seededRng('pool-rank-1'))();
  assertEquals(first === (await other()), false);

  const rng = await seededRng('beta-mean');
  let sum = 0;
  const draws = 200;
  for (let index = 0; index < draws; index += 1) sum += await sampleBeta(2, 3, rng);
  assertAlmostEquals(sum / draws, 0.4, 0.08);

  await assertRejects(() => sampleBeta(0, 1, rng), Error, 'beta parameters must be positive');
});
