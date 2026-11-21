import type { IngredientRole, IngredientSlug, RecipePoolId } from './recipePool.types.ts';

export const CONFIG = {
  ALGORITHM_VERSION: 'pool-rank-1',
  roleWeight: { core: 1, secondary: 0.5, aromatic: 0.25, staple: 0, spice: 0 },
  substitution: { exact: 1, pantryMoreSpecific: 1, pantryMoreGeneral: 0.9, sameFamily: 0.8, none: 0 },
  missingPhi: { core: 0.7, secondary: 0.9, aromatic: 0.95 },
  expiryBeta: 0.3,
  expiryBetaUseSoon: 1,
  expiryTauDays: 3,
  matchExponent: 1,
  qualityExponent: 0.6,
  qAi: 0.3,
  poolFactor: 0.95,
  kappaFree: 0.08,
  kappaPremium: 0.05,
  probationMinMatch: 0.8,
  maxExplorationShare: 0.15,
  candidateLimitDefault: 150,
  candidateLimitMax: 300,
} as const;

const HIERARCHY_HOPS = 4;

export interface SubstitutionNode {
  parent_slug: IngredientSlug | null;
  family_slug: IngredientSlug;
}

export interface SubstitutionCatalog {
  get(slug: IngredientSlug): SubstitutionNode | undefined;
}

export interface RankPantryItem {
  slug: IngredientSlug;
  familySlug: IngredientSlug;
  daysUntilExpiry: number | null;
}

export interface RankRecipeLine {
  slug: IngredientSlug | null;
  role: IngredientRole;
  optional: boolean;
}

export interface RankCandidate {
  id: RecipePoolId;
  status: 'probation' | 'verified';
  alpha: number;
  beta: number;
  lines: readonly RankRecipeLine[];
}

export interface MatchCoverage {
  c: number;
  m: number;
  mPrime: number;
}

export interface ScoredCandidate {
  id: RecipePoolId;
  status: 'probation' | 'verified';
  match: number;
  quality: number;
  score: number;
  eligible: boolean;
}

export type RankDecisionKind = 'pool' | 'ai' | 'pool_empty';

export interface RankDecision {
  decision: RankDecisionKind;
  best: ScoredCandidate | null;
  threshold: number;
  candidateCount: number;
}

export type PlanTier = 'free' | 'premium';
export type QualityDraw = (alpha: number, beta: number, rng: () => Promise<number>) => Promise<number>;

export function poolThreshold(tier: PlanTier): number {
  const anchor = CONFIG.qAi ** CONFIG.qualityExponent;
  const kappa = tier === 'premium' ? CONFIG.kappaPremium : CONFIG.kappaFree;
  return CONFIG.poolFactor * anchor - kappa;
}

export function substitutionCredit(
  pantrySlug: IngredientSlug,
  recipeSlug: IngredientSlug,
  catalog: SubstitutionCatalog,
): number {
  if (pantrySlug === recipeSlug) return CONFIG.substitution.exact;
  if (isAncestor(recipeSlug, pantrySlug, catalog)) return CONFIG.substitution.pantryMoreSpecific;
  if (isAncestor(pantrySlug, recipeSlug, catalog)) return CONFIG.substitution.pantryMoreGeneral;
  const pantryFamily = catalog.get(pantrySlug)?.family_slug;
  const recipeFamily = catalog.get(recipeSlug)?.family_slug;
  if (pantryFamily && recipeFamily && pantryFamily === recipeFamily) return CONFIG.substitution.sameFamily;
  return CONFIG.substitution.none;
}

export function matchCoverage(
  pantry: readonly RankPantryItem[],
  lines: readonly RankRecipeLine[],
  catalog: SubstitutionCatalog,
  useSoon: boolean,
): MatchCoverage {
  let weightSum = 0;
  let weightedScore = 0;
  let phi = 1;
  const expiringDays = new Map<IngredientSlug, number>();

  for (const line of lines) {
    if (line.optional) continue;
    const weight = CONFIG.roleWeight[line.role];
    let best = 0;
    if (line.slug) {
      for (const item of pantry) {
        const credit = substitutionCredit(item.slug, line.slug, catalog);
        if (credit > best) best = credit;
        if (credit > 0 && weight > 0 && item.daysUntilExpiry != null) {
          const previous = expiringDays.get(item.slug);
          if (previous == null || item.daysUntilExpiry < previous) {
            expiringDays.set(item.slug, item.daysUntilExpiry);
          }
        }
      }
    }
    weightSum += weight;
    weightedScore += weight * best;
    if (best === 0 && weight > 0) {
      const missing = missingPhi(line.role);
      if (missing != null) phi *= missing;
    }
  }

  const c = weightSum > 0 ? weightedScore / weightSum : 0;
  const m = c * phi;
  const beta = useSoon ? CONFIG.expiryBetaUseSoon : CONFIG.expiryBeta;
  const mPrime = Math.min(1, m * (1 + beta * expiryShare([...expiringDays.values()])));
  return { c, m, mPrime };
}

export async function seededRng(seed: string): Promise<() => Promise<number>> {
  const seedBytes = new TextEncoder().encode(seed);
  let counter = 0;
  let pending: number[] = [];

  const refill = async () => {
    const body = new Uint8Array(seedBytes.length + 4);
    body.set(seedBytes);
    new DataView(body.buffer).setUint32(seedBytes.length, counter >>> 0);
    counter = (counter + 1) >>> 0;
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', body));
    const view = new DataView(digest.buffer);
    const next: number[] = [];
    for (let offset = 0; offset < digest.byteLength; offset += 4) {
      const value = view.getUint32(offset);
      next.push(value === 0 ? 2 ** -32 : value / 2 ** 32);
    }
    pending = next;
  };

  return async () => {
    const next = pending.pop();
    if (next != null) return next;
    await refill();
    const filled = pending.pop();
    if (filled == null) throw new Error('seeded rng produced an empty block');
    return filled;
  };
}

export async function sampleBeta(alpha: number, beta: number, rng: () => Promise<number>): Promise<number> {
  if (!(alpha > 0) || !(beta > 0) || !Number.isFinite(alpha) || !Number.isFinite(beta)) {
    throw new Error('beta parameters must be positive');
  }
  const left = await sampleGamma(alpha, rng);
  const right = await sampleGamma(beta, rng);
  const total = left + right;
  if (!(total > 0) || !Number.isFinite(total)) throw new Error('beta sample collapsed');
  return left / total;
}

export async function scoreCandidates(input: {
  pantry: readonly RankPantryItem[];
  candidates: readonly RankCandidate[];
  catalog: SubstitutionCatalog;
  useSoon: boolean;
  shownIds: ReadonlySet<string>;
  contextEligible: boolean;
  explorationShare: number;
  rng: () => Promise<number>;
  sampleQuality?: QualityDraw;
}): Promise<ScoredCandidate[]> {
  const draw = input.sampleQuality ?? sampleBeta;
  const ordered = [...input.candidates].sort((left, right) => compareText(left.id, right.id));
  const scored: ScoredCandidate[] = [];

  for (const candidate of ordered) {
    if (!(candidate.alpha > 0) || !(candidate.beta > 0)) throw new Error('beta parameters must be positive');
    const coverage = matchCoverage(input.pantry, candidate.lines, input.catalog, input.useSoon);
    const quality = await draw(candidate.alpha, candidate.beta, input.rng);
    if (!Number.isFinite(quality) || quality < 0 || quality > 1) throw new Error('quality sample out of range');
    const eligible = probationAllowed(candidate, coverage.mPrime, input.contextEligible, input.explorationShare);
    const novelty = input.shownIds.has(candidate.id) ? 0 : 1;
    const score = eligible
      ? coverage.mPrime ** CONFIG.matchExponent * quality ** CONFIG.qualityExponent * novelty
      : 0;
    scored.push({
      id: candidate.id,
      status: candidate.status,
      match: coverage.mPrime,
      quality,
      score,
      eligible,
    });
  }
  return scored;
}

export async function rankCandidates(input: {
  pantry: readonly RankPantryItem[];
  candidates: readonly RankCandidate[];
  catalog: SubstitutionCatalog;
  useSoon: boolean;
  shownIds: ReadonlySet<string>;
  contextEligible: boolean;
  explorationShare: number;
  tier: PlanTier;
  rng: () => Promise<number>;
  sampleQuality?: QualityDraw;
}): Promise<RankDecision> {
  const scored = await scoreCandidates(input);
  const threshold = poolThreshold(input.tier);
  const eligible = scored.filter((candidate) => candidate.eligible);
  if (eligible.length === 0) {
    return { decision: 'pool_empty', best: null, threshold, candidateCount: input.candidates.length };
  }
  eligible.sort((left, right) => {
    if (right.score !== left.score) return right.score - left.score;
    if (right.match !== left.match) return right.match - left.match;
    return compareText(left.id, right.id);
  });
  const best = eligible[0];
  return {
    decision: best.score >= threshold ? 'pool' : 'ai',
    best,
    threshold,
    candidateCount: input.candidates.length,
  };
}

function probationAllowed(
  candidate: RankCandidate,
  match: number,
  contextEligible: boolean,
  explorationShare: number,
): boolean {
  if (candidate.status !== 'probation') return true;
  return (
    contextEligible && match >= CONFIG.probationMinMatch && explorationShare < CONFIG.maxExplorationShare
  );
}

function missingPhi(role: IngredientRole): number | null {
  if (role === 'core' || role === 'secondary' || role === 'aromatic') return CONFIG.missingPhi[role];
  return null;
}

function isAncestor(ancestor: IngredientSlug, node: IngredientSlug, catalog: SubstitutionCatalog): boolean {
  let current = catalog.get(node)?.parent_slug ?? null;
  for (let hop = 0; hop < HIERARCHY_HOPS && current; hop += 1) {
    if (current === ancestor) return true;
    current = catalog.get(current)?.parent_slug ?? null;
  }
  return false;
}

/** Normalized over expiring matches only, so one or more positive weights collapse to 1. */
function expiryShare(days: readonly number[]): number {
  let total = 0;
  for (const day of days) {
    const weight = Math.exp(-Math.max(0, day) / CONFIG.expiryTauDays);
    if (Number.isFinite(weight) && weight > 0) total += weight;
  }
  if (!(total > 0)) return 0;
  return total / total;
}

async function sampleGamma(shape: number, rng: () => Promise<number>): Promise<number> {
  if (!(shape > 0) || !Number.isFinite(shape)) throw new Error('gamma shape must be positive');
  if (shape < 1) {
    const boosted = await sampleGamma(shape + 1, rng);
    const uniform = await rng();
    return boosted * uniform ** (1 / shape);
  }
  const d = shape - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (let attempt = 0; attempt < 10_000; attempt += 1) {
    let x = 0;
    let v = 0;
    do {
      x = await standardNormal(rng);
      v = 1 + c * x;
    } while (v <= 0);
    v = v * v * v;
    const u = await rng();
    if (u < 1 - 0.0331 * (x * x) * (x * x)) return d * v;
    if (Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
  }
  throw new Error('gamma sample did not converge');
}

async function standardNormal(rng: () => Promise<number>): Promise<number> {
  const u1 = await rng();
  const u2 = await rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

function compareText(left: string, right: string): number {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}
