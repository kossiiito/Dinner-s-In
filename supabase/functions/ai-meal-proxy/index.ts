/**
 * Supabase Edge Function: AI meal/recipe proxy (OpenAI server-side only).
 */
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { z } from 'npm:zod@3.24.2';

import { isTimeoutError, newRequestId } from '../_shared/errorResponse.ts';
import { unexpectedErrorResponse } from './errorCodes.ts';
import { canonicalGoalIds, goalSoftInstruction } from './goalInstructions.ts';
import {
  assessPantryViability,
  INSUFFICIENT_PANTRY_MESSAGE,
  recommendPantryStaples,
  type PantryViabilityOptions,
} from './pantryViability.ts';
import {
  findCulinaryViolations,
  normalizeIngredientList,
  stripUnusedIngredients,
} from './recipeNormalize.ts';
import { logExcludedPantry, recipeAllergenTextFields } from './recipeAllergenText.ts';
import { labelsForSpiceIds } from './spiceCatalog.ts';
import {
  canonicalGroupsFor,
  filterSafePantry,
  findAllergenViolations,
  mergeStoredRestrictions,
  normalizeRestrictionList,
  requestExcludedIngredients,
  pantrySafetyPrompt,
  boundedRequestStrings,
  parsePantryIngredients,
  PayloadTooLargeError,
  REQUEST_STRING_LIMIT,
  restrictNameList,
  textMatchesRestriction,
} from './safePantry.ts';
import {
  finalizeReservation,
  parseReservation,
  runMeteredWork,
  type ReservationOutcome,
} from '../_shared/quotaReservation.ts';
import { scheduleRecipePoolShadow } from './recipePoolShadow.ts';
import { parseDailyCap, scheduleRecipePoolIngest } from './recipePoolIngest.ts';
import { isUserInPoolRollout, readMealSource, servePoolRecipe, type PoolServeQuota } from './recipePoolServe.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-idempotency-key',
};

const DEFAULT_RECIPE_MODEL = 'gpt-6-luna';
const PROMPT_VERSION = 'v8';
const OPENAI_TIMEOUT_MS = 20_000;
const MAX_COMPLETION_TOKENS = 8000;

function recipeModel(): string {
  const configured = Deno.env.get('RECIPE_MODEL')?.trim();
  return configured ? configured : DEFAULT_RECIPE_MODEL;
}

function recipeReasoningEffort(): 'none' | 'minimal' | 'low' | 'medium' | 'high' {
  const configured = Deno.env.get('RECIPE_REASONING_EFFORT')?.trim().toLowerCase();
  if (
    configured === 'none' ||
    configured === 'minimal' ||
    configured === 'low' ||
    configured === 'medium' ||
    configured === 'high'
  ) {
    return configured;
  }
  return 'medium';
}
const NUTRITION_DISCLAIMER = 'Informational estimate only; not medical advice.';

type PlanTier = 'free' | 'premium';

const QUOTAS: Record<PlanTier, { daily: number; monthly: number }> = {
  free: { daily: 5, monthly: 60 },
  premium: { daily: 40, monthly: 600 },
};

/** Free tier: generations that fold in child/baby profiles or dinner-share context. */
const FAMILY_FILTERED_MONTHLY: Record<PlanTier, number> = {
  free: 15,
  premium: Number.MAX_SAFE_INTEGER,
};

type NutritionPer100g = {
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g?: number;
  sugar_g?: number;
};

type RecipeBody = {
  title: string;
  minutes?: number;
  servings?: number;
  ingredients: Array<{
    name: string;
    amount: number;
    unit: string;
    from_pantry?: boolean;
    notes?: string | null;
  }>;
  steps: string[];
  nutrition_disclaimer: string;
  nutrition_per_100g?: NutritionPer100g;
  image_url?: string;
};

const KEYWORD_LABELS: Record<string, string> = {
  high_protein: 'high protein',
  low_carb: 'low carb',
  vegan: 'vegan',
  vegetarian: 'vegetarian',
  low_fat: 'low fat',
  gluten_free: 'gluten free',
  keto: 'keto',
  pescatarian: 'pescatarian',
};

/**
 * How strictly a generated recipe should stick to the caller's pantry vs.
 * intentionally suggest a shopping trip. Must be included in the cache key
 * (see `computeCacheKey`) so the three modes never collide on the same
 * cached recipe for otherwise-identical inputs.
 */
type PantryMode = 'pantry_only' | 'mainly_pantry' | 'shopping_trip';
const PANTRY_MODES: PantryMode[] = ['pantry_only', 'mainly_pantry', 'shopping_trip'];
const DEFAULT_PANTRY_MODE: PantryMode = 'mainly_pantry';

function sanitizePantryMode(value: unknown): PantryMode {
  return typeof value === 'string' && (PANTRY_MODES as string[]).includes(value)
    ? (value as PantryMode)
    : DEFAULT_PANTRY_MODE;
}

function sanitizeKeywords(values: unknown): string[] {
  if (!Array.isArray(values)) return [];
  return Array.from(
    new Set(
      values
        .filter((v): v is string => typeof v === 'string')
        .map((v) => v.trim().toLowerCase())
        .filter((v) => v in KEYWORD_LABELS),
    ),
  ).sort();
}

const MEAL_PREFERENCE_OPTIONS: Record<string, string[]> = {
  cuisine: ['American', 'Italian', 'Mexican', 'Asian', 'Mediterranean', 'Indian', 'Middle Eastern', 'Bulgarian'],
  meal_type: ['Breakfast', 'Lunch', 'Dinner', 'Snack'],
  cooking_time: ['Up to 15 min', 'Up to 30 min', 'Up to 45 min', '45+ min'],
  difficulty: ['Easy', 'Medium', 'Advanced'],
  nutrition_focus: ['High protein', 'Lighter meals', 'Balanced', 'Lower-carb'],
  spice_level: ['Mild', 'Medium', 'Spicy'],
  budget: ['Budget-friendly', 'Standard', 'No limit'],
  equipment: ['Stovetop', 'Oven', 'Air fryer', 'Slow cooker', 'Blender'],
  servings: ['1', '2', '3–4', '5+'],
  cooking_style: ['One-pot', 'Quick', 'Batch cooking', 'Comfort food', 'Fresh & light'],
};

function sanitizeMealPreferences(value: unknown): Record<string, string[]> {
  if (!value || typeof value !== 'object') return {};
  const source = value as Record<string, unknown>;
  const result: Record<string, string[]> = {};
  for (const [group, allowed] of Object.entries(MEAL_PREFERENCE_OPTIONS)) {
    const selected = Array.isArray(source[group])
      ? source[group].filter((item): item is string => typeof item === 'string' && allowed.includes(item))
      : [];
    if (selected.length > 0) result[group] = Array.from(new Set(selected));
  }
  const custom = Array.isArray(source.custom)
    ? source.custom
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item.trim().replace(/\s+/g, ' ').slice(0, 40))
        .filter(Boolean)
    : [];
  if (custom.length > 0) result.custom = Array.from(new Set(custom)).slice(0, 20);
  return result;
}

function sanitizeSpiceLabels(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return Array.from(
    new Set(
      value
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item.trim().replace(/\s+/g, ' ').slice(0, 40))
        .filter(Boolean),
    ),
  )
    .sort()
    .slice(0, 40);
}

function spiceConflictsWithAvoidance(spice: string, avoidanceTerms: readonly string[]): boolean {
  return avoidanceTerms.some((term) => textMatchesRestriction(spice, term));
}

function spiceRackIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter(Boolean);
}

function filterAvailableSpices(value: unknown, avoidanceTerms: readonly string[]): string[] {
  return sanitizeSpiceLabels(value).filter((spice) => !spiceConflictsWithAvoidance(spice, avoidanceTerms));
}

function sanitizePreferences(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object') return {};
  const source = value as Record<string, unknown>;
  return {
    diet: dedupeStrings(source.diet, REQUEST_STRING_LIMIT),
    allergens: dedupeStrings(source.allergens, REQUEST_STRING_LIMIT),
    goals: canonicalGoalIds(source.goals),
    meal_preferences: sanitizeMealPreferences(source.meal_preferences),
    available_spices: sanitizeSpiceLabels(source.available_spices),
  };
}

function sanitizeExcludedTitles(values: unknown): string[] {
  if (!Array.isArray(values)) return [];
  return Array.from(
    new Set(
      values
        .filter((v): v is string => typeof v === 'string')
        .map((v) => v.trim().replace(/\s+/g, ' '))
        .filter(Boolean),
    ),
  ).slice(-20);
}

function normalizeRecipeTitle(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

function isExcludedTitle(title: string, excludedTitles: string[]): boolean {
  const normalizedTitle = normalizeRecipeTitle(title);
  return excludedTitles.some((excluded) => normalizeRecipeTitle(excluded) === normalizedTitle);
}

function sanitizeServings(value: unknown): number | undefined {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  if (!Number.isFinite(n)) return undefined;
  const rounded = Math.round(n);
  if (rounded < 1 || rounded > 12) return undefined;
  return rounded;
}

function coerceNutritionNumber(value: unknown): number {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 10) / 10 : 0;
}

function normalizeNutrition(value: unknown): NutritionPer100g {
  const v = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const result: NutritionPer100g = {
    calories: coerceNutritionNumber(v.calories),
    protein_g: coerceNutritionNumber(v.protein_g),
    carbs_g: coerceNutritionNumber(v.carbs_g),
    fat_g: coerceNutritionNumber(v.fat_g),
  };
  if (v.fiber_g != null) result.fiber_g = coerceNutritionNumber(v.fiber_g);
  if (v.sugar_g != null) result.sugar_g = coerceNutritionNumber(v.sugar_g);
  return result;
}

async function sha256(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function normalizeIngredients(ingredients: string[]): string {
  return ingredients
    .map((i) => i.toLowerCase().trim())
    .filter(Boolean)
    .sort()
    .join(',');
}

// Recursively sorts object keys and array contents so that inputs that are
// semantically identical (e.g. diet tags in a different order) hash the same,
// while inputs that differ in any value hash differently.
function normalizeValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value
      .map(normalizeValue)
      .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  }
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(obj).sort()) {
      sorted[key] = normalizeValue(obj[key]);
    }
    return sorted;
  }
  return value;
}

async function computeCacheKey(
  ingredients: string[],
  preferences: Record<string, unknown>,
  servings: number | undefined,
  keywords: string[],
  pantryMode: PantryMode,
  useSoonOnly: boolean,
  excludedTitles: string[],
): Promise<string> {
  const prefs = JSON.stringify(normalizeValue(preferences));
  const kw = JSON.stringify([...keywords].sort());
  const excluded = JSON.stringify(excludedTitles.map((title) => title.toLowerCase()).sort());
  const payload = `${normalizeIngredients(ingredients)}|${prefs}|${servings ?? ''}|${kw}|${pantryMode}|useSoon:${useSoonOnly}|excluded:${excluded}|${recipeModel()}|${PROMPT_VERSION}`;
  return sha256(payload);
}

function isValidRecipe(json: unknown): json is RecipeBody {
  if (!json || typeof json !== 'object') return false;
  const r = json as RecipeBody;
  if (typeof r.title !== 'string' || !r.title.trim()) return false;
  if (!Array.isArray(r.steps) || r.steps.length === 0) return false;
  if (!Array.isArray(r.ingredients) || r.ingredients.length === 0) return false;
  return r.ingredients.every(
    (i) => typeof i.name === 'string' && typeof i.amount === 'number' && typeof i.unit === 'string',
  );
}

function withNormalizedIngredients(parsed: unknown): unknown {
  if (!parsed || typeof parsed !== 'object') return parsed;
  const source = parsed as Record<string, unknown>;
  if (!Array.isArray(source.ingredients)) return parsed;
  return { ...source, ingredients: normalizeIngredientList(source.ingredients) };
}

function normalizeRecipe(json: unknown, requestedServings: number | undefined): RecipeBody | null {
  if (!json || typeof json !== 'object') return null;
  const source = json as Record<string, unknown>;
  const candidate = { ...source, ingredients: normalizeIngredientList(source.ingredients) };
  if (!isValidRecipe(candidate)) return null;
  const servings = sanitizeServings(candidate.servings) ?? requestedServings;
  return {
    ...candidate,
    nutrition_disclaimer: NUTRITION_DISCLAIMER,
    nutrition_per_100g: normalizeNutrition(candidate.nutrition_per_100g),
    ...(servings ? { servings } : {}),
  };
}

async function resolvePlanTier(
  admin: ReturnType<typeof createClient>,
  userId: string,
): Promise<PlanTier> {
  const { data } = await admin
    .from('subscriptions')
    .select('status, expires_at')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!data) return 'free';
  const active = data.status === 'active' || data.status === 'grace';
  if (!active) return 'free';
  if (data.expires_at && new Date(data.expires_at).getTime() < Date.now()) return 'free';
  return 'premium';
}

type CombinedRestrictions = {
  allergens: string[];
  dislikes: string[];
  likes: string[];
  diet_tags: string[];
  member_count: number;
};

function dedupeStrings(
  values: unknown,
  limit?: { maxItems: number; maxLength: number },
): string[] {
  if (limit) {
    const bounded = boundedRequestStrings(values, limit);
    if (bounded === null) throw new PayloadTooLargeError();
    return bounded;
  }
  if (!Array.isArray(values)) return [];
  return Array.from(
    new Set(
      values
        .filter((v): v is string => typeof v === 'string')
        .map((v) => v.trim())
        .filter(Boolean),
    ),
  ).sort();
}

/**
 * Fold in (a) locally-selected child/baby profile restrictions
 * (`extra_restrictions`) and (b) an active "Share a dinner" session's
 * combined restrictions (`shared_preferences.share_id`).
 */
async function resolveCombinedRestrictions(
  admin: ReturnType<typeof createClient>,
  userId: string,
  _tier: PlanTier,
  extraRestrictions: Record<string, unknown>,
  sharedPreferences: Record<string, unknown>,
): Promise<CombinedRestrictions | null> {
  const allergens = dedupeStrings(extraRestrictions.allergies ?? extraRestrictions.allergens, REQUEST_STRING_LIMIT);
  const dislikes = dedupeStrings(extraRestrictions.dislikes, REQUEST_STRING_LIMIT);
  const likes = dedupeStrings(extraRestrictions.likes, REQUEST_STRING_LIMIT);
  let dietTags: string[] = [];
  let memberCount = 0;

  const shareId = typeof sharedPreferences.share_id === 'string' ? sharedPreferences.share_id : '';
  if (shareId) {
    const { data: share } = await admin
      .from('dinner_shares')
      .select('id, host_user_id, status, expires_at')
      .eq('id', shareId)
      .maybeSingle();

    const isHost = share?.host_user_id === userId;
    // A shared dinner is host-owned recipe context. Guests may join and view
    // the session, but their own recipe generation must never consume the
    // host's pantry context or apply the shared restrictions.
    if (!isHost) return hasLocalFamilyRestrictions(extraRestrictions)
      ? {
          allergens,
          dislikes,
          likes,
          diet_tags: [],
          member_count: 0,
        }
      : null;
    let isMember = isHost;
    if (share && !isMember) {
      const { data: membership } = await admin
        .from('dinner_share_members')
        .select('user_id')
        .eq('share_id', shareId)
        .eq('user_id', userId)
        .maybeSingle();
      isMember = Boolean(membership);
    }

    if (
      share &&
      share.status === 'active' &&
      isMember &&
      // Expiry is checked here as well as in the share UI so a stale client
      // cannot keep applying a session after its 24-hour lifetime.
      !(share.expires_at && new Date(share.expires_at).getTime() <= Date.now())
    ) {
      const { data: memberRows } = await admin
        .from('dinner_share_members')
        .select('user_id')
        .eq('share_id', shareId);
      const memberIds = Array.from(new Set([share.host_user_id, ...(memberRows ?? []).map((m) => m.user_id)]));
      memberCount = memberIds.length;

      const { data: prefRows } = await admin
        .from('preferences')
        .select('diet_tags, allergens')
        .in('user_id', memberIds);
      for (const row of prefRows ?? []) {
        allergens.push(...dedupeStrings(row.allergens));
        dietTags.push(...dedupeStrings(row.diet_tags));
      }

      const { data: shareProfileRows } = await admin
        .from('dinner_share_profiles')
        .select('profile_id')
        .eq('share_id', shareId);
      const profileIds = (shareProfileRows ?? []).map((r) => r.profile_id);
      if (profileIds.length > 0) {
        const { data: profileRows } = await admin
          .from('member_profiles')
          .select('allergies, dislikes, likes')
          .in('id', profileIds);
        for (const row of profileRows ?? []) {
          allergens.push(...dedupeStrings(row.allergies));
          dislikes.push(...dedupeStrings(row.dislikes));
          likes.push(...dedupeStrings(row.likes));
        }
      }
    }
  }

  const merged: CombinedRestrictions = {
    allergens: dedupeStrings(allergens),
    dislikes: dedupeStrings(dislikes),
    likes: dedupeStrings(likes),
    diet_tags: dedupeStrings(dietTags),
    member_count: memberCount,
  };

  const isEmpty =
    merged.allergens.length === 0 &&
    merged.dislikes.length === 0 &&
    merged.likes.length === 0 &&
    merged.diet_tags.length === 0;
  return isEmpty ? null : merged;
}

type AdminClient = ReturnType<typeof createClient>;
type QuotaExceeded = Extract<ReservationOutcome, { outcome: 'quota_exceeded' }>;

function quotaCount(value: number | undefined): number {
  if (typeof value !== 'number') throw new Error('quota_count_missing');
  return value;
}

function mealQuotaResponse(tier: PlanTier, result: QuotaExceeded): Response {
  const headers = { ...corsHeaders, 'Content-Type': 'application/json' };
  if (result.error === 'daily_quota_exceeded') {
    return new Response(
      JSON.stringify({
        error: 'daily_quota_exceeded',
        code: 'QUOTA_EXCEEDED',
        tier,
        daily: quotaCount(result.daily),
        limit: result.limit,
      }),
      { status: 429, headers },
    );
  }
  const error = result.error === 'family_filtered_quota_exceeded'
    ? 'family_filtered_quota_exceeded'
    : 'monthly_quota_exceeded';
  return new Response(
    JSON.stringify({
      error,
      code: 'QUOTA_EXCEEDED',
      tier,
      monthly: quotaCount(result.monthly),
      limit: result.limit,
    }),
    { status: 429, headers },
  );
}

/** One source for the meal quota, so AI generations and pool serves reserve against the same limits. */
function mealQuota(tier: PlanTier, usesFamilyContext: boolean, now: Date): PoolServeQuota {
  return {
    planTier: tier,
    dayStart: sofiaDayStart(now).toISOString(),
    monthStart: sofiaMonthStart(now).toISOString(),
    dailyLimit: QUOTAS[tier].daily,
    monthlyLimit: QUOTAS[tier].monthly,
    familyMonthlyLimit: usesFamilyContext && tier === 'free' ? FAMILY_FILTERED_MONTHLY.free : null,
  };
}

/** record_pool_serve refuses with reserve_metered_usage's own body as the error detail. */
function poolQuotaResponse(tier: PlanTier, detail: string | null): Response {
  if (detail == null) throw new Error('pool_quota_detail_missing');
  const outcome = parseReservation(detail);
  if (outcome.outcome !== 'quota_exceeded') throw new Error('pool_quota_detail_invalid');
  return mealQuotaResponse(tier, outcome);
}

async function reserveMealGeneration(
  admin: AdminClient,
  userId: string,
  tier: PlanTier,
  usesFamilyContext: boolean,
  idempotencyKey: string | null,
): Promise<ReservationOutcome> {
  const quota = mealQuota(tier, usesFamilyContext, new Date());
  const { data, error } = await admin.rpc('reserve_metered_usage', {
    p_user_id: userId,
    p_meter: 'meal_generation',
    p_plan_tier: quota.planTier,
    p_day_start: quota.dayStart,
    p_week_start: null,
    p_month_start: quota.monthStart,
    p_daily_limit: quota.dailyLimit,
    p_weekly_limit: null,
    p_monthly_limit: quota.monthlyLimit,
    p_family_monthly_limit: quota.familyMonthlyLimit,
    p_uses_family_context: usesFamilyContext,
    p_idempotency_key: idempotencyKey,
  });
  if (error) throw error;
  return parseReservation(data);
}

async function replayStoredRecipe(
  admin: AdminClient,
  recipeId: string | null,
  avoidanceTerms: string[],
  pantryMode: PantryMode,
  safeNames: string[],
  pantryOptions: PantryViabilityOptions,
  poolEnabled: boolean,
): Promise<Response> {
  if (!recipeId) throw new MealProxyError('GENERATION_FAILED', 500);
  const { data: recipe } = await admin
    .from('recipes')
    .select('id, body_json')
    .eq('id', recipeId)
    .single();
  if (!recipe) throw new MealProxyError('GENERATION_FAILED', 500);

  const stored = recipe.body_json as RecipeBody;
  if (recipeViolatesRestrictions(stored, avoidanceTerms)) {
    throw new MealProxyError('ALLERGEN_VIOLATION', 422);
  }
  if (pantryMode === 'pantry_only' && !recipeIsViable(stored)) {
    return insufficientHttp(insufficientFromPantry(safeNames, pantryOptions, avoidanceTerms), poolEnabled);
  }
  return new Response(
    JSON.stringify({ status: 'success', ...stored, id: recipe.id, cached: true, poolEnabled }),
    { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
  );
}

function hasCustomMealText(preferences: Record<string, unknown>): boolean {
  const meal = preferences.meal_preferences;
  if (!meal || typeof meal !== 'object') return false;
  const custom = (meal as Record<string, unknown>).custom;
  return Array.isArray(custom) && custom.length > 0;
}

function hasLocalFamilyRestrictions(extraRestrictions: Record<string, unknown>): boolean {
  return (
    dedupeStrings(extraRestrictions.allergies ?? extraRestrictions.allergens, REQUEST_STRING_LIMIT).length > 0 ||
    dedupeStrings(extraRestrictions.dislikes, REQUEST_STRING_LIMIT).length > 0 ||
    dedupeStrings(extraRestrictions.likes, REQUEST_STRING_LIMIT).length > 0
  );
}

// Daily/monthly quota windows are calendar boundaries in Europe/Sofia (the
// app's primary market), not UTC — UTC midnight lands at 02:00-03:00 Sofia
// time, which would make the "daily reset" feel 2-3 hours late/early for
// users. `sofiaOffsetMinutes` derives the current UTC offset (handles the
// EET/EEST DST switch automatically) so the boundary is always Sofia local
// midnight / month-start, converted back to the correct UTC instant for the
// `created_at >= X` comparison inside reserve_metered_usage.
function sofiaOffsetMinutes(date: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Sofia',
    timeZoneName: 'shortOffset',
  }).formatToParts(date);
  const raw = parts.find((p) => p.type === 'timeZoneName')?.value ?? 'GMT+2';
  const match = raw.match(/GMT([+-]\d+)(?::(\d+))?/);
  if (!match) return 120;
  const hours = parseInt(match[1], 10);
  const minutes = match[2] ? parseInt(match[2], 10) : 0;
  return hours * 60 + (hours < 0 ? -minutes : minutes);
}

function sofiaDayStart(now: Date): Date {
  const offsetMin = sofiaOffsetMinutes(now);
  const sofiaShifted = new Date(now.getTime() + offsetMin * 60_000);
  const midnightShifted = Date.UTC(
    sofiaShifted.getUTCFullYear(),
    sofiaShifted.getUTCMonth(),
    sofiaShifted.getUTCDate(),
  );
  return new Date(midnightShifted - offsetMin * 60_000);
}

function sofiaMonthStart(now: Date): Date {
  const offsetMin = sofiaOffsetMinutes(now);
  const sofiaShifted = new Date(now.getTime() + offsetMin * 60_000);
  const monthStartShifted = Date.UTC(sofiaShifted.getUTCFullYear(), sofiaShifted.getUTCMonth(), 1);
  return new Date(monthStartShifted - offsetMin * 60_000);
}

const USE_SOON_INSTRUCTION =
  'USE-SOON MODE: The pantry list contains ONLY ingredients that expire within a few days. Prioritize using as many of them as possible so they are not wasted. The recipe should center on these expiring items.';

const CULINARY_RULES = `CULINARY RULES — HARD:
- Every ingredient in "ingredients" MUST be used in "steps". Never list a phantom item such as unused water, an extra egg, or a garnish that the steps never touch.
- Never mention a food in the title, steps, or a garnish unless that food is in "ingredients". No mint in the title unless mint is listed. No lemon zest unless lemon is listed.
- If one ingredient is split across parts of the dish, state the portions in the ingredient "notes" and again in the steps. Do not invent a second copy of that ingredient.
- "name" is the food only. Never put a cooking action, technique, time, temperature, or instruction in the name.
- "notes" may only be a prep state or a portion split, such as "chopped", "for the salad", or "half for the patties". Sautéing, baking, simmering, and every other cooking action belong only in "steps".
- Cucumbers and other fresh salad vegetables stay raw. NEVER bake, roast, or pan-fry a cucumber. A raw chopped vegetable mix is a salad, relish, or salsa — never a ragout or a stew.
- Do not dump raw eggs or cold dairy into an overcrowded skillet of fried ground meat unless the dish is an intentional scramble or shakshuka.
- Seasonings that are to taste use amount 0 and unit "". The app shows that as "To taste". Never put a literal 0 in the ingredient name.
- Pluralize count nouns: "1 Egg" / "2 Eggs", "1 Lemon" / "2 Lemons".
- Units must be one of: g, ml, tbsp, tsp, count. Do not use pounds, ounces, or cups.
- "minutes" is preparation plus active cooking time.
- "nutrition_per_100g" is a realistic estimate from the actual ingredient weights and typical macro densities of the finished dish. Do not return a static placeholder near 200 kcal and 14 g protein.`;

const OWNED_FLAVOR_CLAUSE =
  ' Baseline staples (water, salt, black pepper, cooking oil) and items in available_spices are already owned, even when they are absent from the pantry list. Mark them from_pantry true with amount 0 and unit "". They do not make a meal by themselves.';

const PANTRY_MODE_INSTRUCTIONS: Record<PantryMode, string> = {
  pantry_only:
    'PANTRY MODE — "Only what I have": Every ingredient MUST come from the provided pantry list, plus baseline staples and available_spices. Do NOT invent a dish from seasonings, oils, water, sauces, broth, or aromatics alone (onion, garlic, ginger, chili, lemon, lime). One mild item such as a single onion or a head of lettuce is not a meal. A meal-capable food such as potatoes, eggs, rice, pasta, bread, or chicken may stand alone. If the pantry cannot make a real dish, set status to "insufficient_ingredients", write a short message, and list 2 to 4 recommended_staples (choose from eggs, rice, pasta, canned beans, potatoes, chicken; skip items already in the pantry or blocked by allergens or diet). For that status leave title "", minutes 0, servings 0, ingredients [], and steps []. If you can cook a real dish, set status to "success", fill the recipe, set from_pantry true on every ingredient, and leave message "" and recommended_staples [].' +
    OWNED_FLAVOR_CLAUSE,
  mainly_pantry:
    'PANTRY MODE — "Mainly what I have": Prefer using the provided pantry ingredients as the base of the recipe. You may add a small number of missing ingredients (ideally 3 or fewer) if they meaningfully improve the dish. Mark from_pantry accurately per ingredient — true for items in the pantry list, false for anything the user needs to buy.' +
    OWNED_FLAVOR_CLAUSE,
  shopping_trip:
    'PANTRY MODE — "I\'ll go shopping": The user plans to go grocery shopping and wants inspiration, not a pantry-clearing recipe. Intentionally design a recipe that mostly requires NEW ingredients the user does not currently have — treat the pantry list only as light flavor inspiration, using at most one or two pantry items if they fit naturally. Mark from_pantry accurately per ingredient (most should be false).' +
    OWNED_FLAVOR_CLAUSE,
};

function flavorInventoryInstruction(spices: readonly string[]): string {
  const owned = spices.length > 0 ? spices.join(', ') : 'none';
  return `FLAVOR INVENTORY — HARD:
- Baseline kitchen staples are always available: water, salt, black pepper, and cooking oil (sunflower oil or olive oil). Use one only when a step actually uses it. Set amount to 0, unit to "", and from_pantry to true. Do not assign grams.
- Owned herbs, spices, condiments, and sweeteners: [${owned}]. You may use any of them to build flavor. Set amount to 0, unit to "", and from_pantry to true. Do not assign grams.
- Do not add any herb, spice, sauce, condiment, or sweetener outside that owned list, including in the title or steps. When the owned list is none, use none of them. Salt and black pepper remain allowed.
- These staples and owned flavor items never count as a meal by themselves.`;
}

/** A stored recipe we cannot inspect is treated as unsafe. */
function recipeViolatesRestrictions(recipe: RecipeBody, restrictions: readonly string[]): boolean {
  if (!recipe || !Array.isArray(recipe.ingredients) || !Array.isArray(recipe.steps)) return true;
  return findAllergenViolations(recipeAllergenTextFields(recipe), restrictions).length > 0;
}

function collectAvoidanceTerms(
  preferences: Record<string, unknown>,
  extraRestrictions: Record<string, unknown> = {},
): string[] {
  const combined = preferences.combined_restrictions as CombinedRestrictions | undefined;
  return normalizeRestrictionList([
    ...dedupeStrings(preferences.allergens),
    ...dedupeStrings(preferences.excluded_ingredients),
    ...dedupeStrings(combined?.allergens),
    ...dedupeStrings(combined?.dislikes),
    ...dedupeStrings(extraRestrictions.allergies ?? extraRestrictions.allergens, REQUEST_STRING_LIMIT),
    ...dedupeStrings(extraRestrictions.dislikes, REQUEST_STRING_LIMIT),
    ...dedupeStrings(extraRestrictions.excludedIngredients, REQUEST_STRING_LIMIT),
  ]);
}

type InsufficientIngredients = {
  status: 'insufficient_ingredients';
  message: string;
  recommended_staples: string[];
};

type GeneratedMeal = { status: 'success'; recipe: RecipeBody } | InsufficientIngredients;

function viabilityOptions(
  preferences: Record<string, unknown>,
  extraAllergens: string[] = [],
  extraDiet: string[] = [],
): PantryViabilityOptions {
  const combined = preferences.combined_restrictions as CombinedRestrictions | undefined;
  return {
    dietTags: dedupeStrings([
      ...dedupeStrings(preferences.diet),
      ...dedupeStrings(combined?.diet_tags),
      ...extraDiet,
    ]),
    allergens: dedupeStrings([
      ...dedupeStrings(preferences.allergens),
      ...dedupeStrings(combined?.allergens),
      ...extraAllergens,
    ]),
  };
}

function insufficientFromPantry(
  ingredients: string[],
  options: PantryViabilityOptions,
  avoidanceTerms: readonly string[] = [],
): InsufficientIngredients {
  const assessment = assessPantryViability(ingredients, options);
  const recommended = assessment.viable
    ? recommendPantryStaples(ingredients, options)
    : assessment.recommended_staples;
  return {
    status: 'insufficient_ingredients',
    message: assessment.viable ? INSUFFICIENT_PANTRY_MESSAGE : assessment.message,
    recommended_staples: restrictNameList(recommended, avoidanceTerms),
  };
}

function insufficientHttp(body: InsufficientIngredients, poolEnabled: boolean): Response {
  return new Response(JSON.stringify({ ...body, poolEnabled }), {
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function recipeIsViable(recipe: RecipeBody): boolean {
  return assessPantryViability(recipe.ingredients.map((item) => item.name)).viable;
}

const pantryOnlyModelSchema = z
  .object({
    status: z.enum(['success', 'insufficient_ingredients']),
    title: z.string(),
    minutes: z.number(),
    servings: z.number(),
    ingredients: z.array(
      z.object({
        name: z.string(),
        amount: z.number(),
        unit: z.string(),
        from_pantry: z.boolean(),
        notes: z.string().nullable(),
      }),
    ),
    steps: z.array(z.string()),
    nutrition_disclaimer: z.string(),
    nutrition_per_100g: z.object({
      calories: z.number(),
      protein_g: z.number(),
      carbs_g: z.number(),
      fat_g: z.number(),
      fiber_g: z.number().optional(),
      sugar_g: z.number().optional(),
    }),
    message: z.string().max(280),
    recommended_staples: z.array(z.string()),
  })
  .superRefine((value, ctx) => {
    if (value.status === 'success') {
      if (!value.title.trim() || value.ingredients.length === 0 || value.steps.length === 0) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'success recipe is incomplete' });
      }
      return;
    }
    const message = value.message.trim();
    if (message.length < 1 || message.length > 280) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'insufficient message is missing' });
    }
  });

const RECIPE_INGREDIENT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    name: { type: 'string' },
    amount: { type: 'number' },
    unit: { type: 'string' },
    from_pantry: { type: 'boolean' },
    notes: { type: ['string', 'null'] },
  },
  required: ['name', 'amount', 'unit', 'from_pantry', 'notes'],
} as const;

const NUTRITION_RESPONSE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    calories: { type: 'number' },
    protein_g: { type: 'number' },
    carbs_g: { type: 'number' },
    fat_g: { type: 'number' },
    fiber_g: { type: 'number' },
    sugar_g: { type: 'number' },
  },
  required: ['calories', 'protein_g', 'carbs_g', 'fat_g', 'fiber_g', 'sugar_g'],
} as const;

const PANTRY_ONLY_RESPONSE_FORMAT = {
  type: 'json_schema',
  json_schema: {
    name: 'pantry_only_meal',
    strict: true,
    schema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        status: { type: 'string', enum: ['success', 'insufficient_ingredients'] },
        title: { type: 'string' },
        minutes: { type: 'integer' },
        servings: { type: 'integer' },
        ingredients: { type: 'array', items: RECIPE_INGREDIENT_SCHEMA },
        steps: { type: 'array', items: { type: 'string' } },
        nutrition_disclaimer: { type: 'string' },
        nutrition_per_100g: NUTRITION_RESPONSE_SCHEMA,
        message: { type: 'string' },
        recommended_staples: { type: 'array', items: { type: 'string' } },
      },
      required: [
        'status',
        'title',
        'minutes',
        'servings',
        'ingredients',
        'steps',
        'nutrition_disclaimer',
        'nutrition_per_100g',
        'message',
        'recommended_staples',
      ],
    },
  },
};

const RECIPE_RESPONSE_FORMAT = {
  type: 'json_schema',
  json_schema: {
    name: 'meal_recipe',
    strict: true,
    schema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        title: { type: 'string' },
        minutes: { type: 'integer' },
        servings: { type: 'integer' },
        ingredients: { type: 'array', items: RECIPE_INGREDIENT_SCHEMA },
        steps: { type: 'array', items: { type: 'string' } },
        nutrition_disclaimer: { type: 'string' },
        nutrition_per_100g: NUTRITION_RESPONSE_SCHEMA,
      },
      required: [
        'title',
        'minutes',
        'servings',
        'ingredients',
        'steps',
        'nutrition_disclaimer',
        'nutrition_per_100g',
      ],
    },
  },
};

const recipeModelSchema = z.object({
  title: z.string(),
  minutes: z.number(),
  servings: z.number(),
  ingredients: z.array(
    z.object({
      name: z.string(),
      amount: z.number(),
      unit: z.string(),
      from_pantry: z.boolean(),
      notes: z.string().nullable(),
    }),
  ),
  steps: z.array(z.string()),
  nutrition_disclaimer: z.string(),
  nutrition_per_100g: z.object({
    calories: z.number(),
    protein_g: z.number(),
    carbs_g: z.number(),
    fat_g: z.number(),
    fiber_g: z.number().optional(),
    sugar_g: z.number().optional(),
  }),
});

function coercePantryOnlyModel(
  value: z.infer<typeof pantryOnlyModelSchema>,
  ingredients: string[],
  options: PantryViabilityOptions,
  requestedServings: number | undefined,
  avoidanceTerms: readonly string[] = [],
): GeneratedMeal {
  if (value.status === 'insufficient_ingredients') {
    const staples = value.recommended_staples.map((item) => item.trim()).filter(Boolean).slice(0, 4);
    const recommended = staples.length >= 2 ? staples : recommendPantryStaples(ingredients, options);
    return {
      status: 'insufficient_ingredients',
      message: value.message.trim().slice(0, 280) || INSUFFICIENT_PANTRY_MESSAGE,
      recommended_staples: restrictNameList(recommended, avoidanceTerms),
    };
  }
  const { status: _status, message: _message, recommended_staples: _staples, ...recipeFields } = value;
  const recipe = normalizeRecipe(recipeFields, requestedServings);
  if (!recipe || !recipeIsViable(recipe)) return insufficientFromPantry(ingredients, options, avoidanceTerms);
  return { status: 'success', recipe };
}

async function callOpenAI(
  ingredients: string[],
  preferences: Record<string, unknown>,
  servings: number | undefined,
  keywords: string[],
  pantryMode: PantryMode,
  useSoonOnly = false,
  excludedTitles: string[] = [],
  strictAllergenRetry = false,
  allergenRestrictionsForStrict: string[] = [],
  strictExcludedTitleRetry = false,
  strictCulinaryRetry = false,
  culinaryViolations: string[] = [],
): Promise<GeneratedMeal> {
  const apiKey = Deno.env.get('OPENAI_API_KEY');
  if (!apiKey) throw new MealProxyError('GENERATION_FAILED', 500);

  const avoidanceTerms = collectAvoidanceTerms(preferences);
  const availableSpices = filterAvailableSpices(preferences.available_spices, avoidanceTerms);
  const flavorInstruction = `\n${flavorInventoryInstruction(availableSpices)}`;
  const combined = preferences.combined_restrictions as CombinedRestrictions | undefined;
  const combinedInstruction = combined
    ? `\nCombined household/group restrictions to respect (from linked child/baby profiles and/or a "Share a dinner" session with ${combined.member_count || 'multiple'} people): ` +
      `hard-avoid allergens [${combined.allergens.join(', ') || 'none'}]; hard-avoid disliked ingredients [${combined.dislikes.join(', ') || 'none'}]; ` +
      `diet types to honor [${combined.diet_tags.join(', ') || 'none'}]; prefer liked ingredients when possible [${combined.likes.join(', ') || 'none'}]. ` +
      `This recipe must be safe and suitable for EVERYONE in the group — allergens and disliked foods are non-negotiable.`
    : '';

  const servingsInstruction = servings
    ? `\nScale ingredient amounts so the recipe serves exactly ${servings} people. Set "servings" to ${servings}.`
    : '';
  const keywordLabels = keywords.map((k) => KEYWORD_LABELS[k]).filter(Boolean);
  const keywordInstruction =
    keywordLabels.length > 0
      ? `\nThe recipe must satisfy these dietary preferences: ${keywordLabels.join(', ')}.`
      : '';

  const pantryModeInstruction = `\n${PANTRY_MODE_INSTRUCTIONS[pantryMode]}`;
  const useSoonInstruction = useSoonOnly ? `\n${USE_SOON_INSTRUCTION}` : '';
  const strictAllergenInstruction = strictAllergenRetry
    ? `\nCRITICAL ALLERGEN RETRY: Your previous recipe included a forbidden food. Generate a completely different recipe that contains ZERO trace of these allergens or disliked ingredients in any ingredient, title, or step: [${allergenRestrictionsForStrict.join(', ')}]. Double-check every ingredient name.`
    : '';
  const excludedTitlesInstruction =
    excludedTitles.length > 0
      ? `\nEXCLUDED TITLES — HARD RULE: You MUST NOT use any title from this list, including with different capitalization or spacing. Create a meaningfully different dish and choose a new title: [${excludedTitles.join(', ')}].`
      : '';
  const strictExcludedTitleInstruction = strictExcludedTitleRetry
    ? '\nCRITICAL TITLE RETRY: Your previous title was excluded. Generate a completely different recipe and title; verify the title is not in the excluded list before responding.'
    : '';
  const culinaryRetryInstruction =
    strictCulinaryRetry && culinaryViolations.length > 0
      ? `\nCRITICAL CULINARY RETRY: The previous recipe broke these rules: ${culinaryViolations.slice(0, 8).join('; ')}. Generate the recipe again. Every listed ingredient must be used in the steps. Do not cook cucumbers with heat. Do not name a food in the title or steps unless it is in the ingredient list. Keep cooking actions out of ingredient names and notes.`
      : '';

  const strictPantry = pantryMode === 'pantry_only';
  const safetyClauses = pantrySafetyPrompt(pantryMode, avoidanceTerms);
  const safetyDirective = safetyClauses ? `\n${safetyClauses}` : '';
  const ingredientContract = '{name, amount, unit, from_pantry, notes}';
  const contract = strictPantry
    ? `Required JSON fields: status ("success" or "insufficient_ingredients"), title, minutes (integer), servings (integer), ingredients (array of ${ingredientContract}), steps (array of strings), nutrition_disclaimer (exactly: "${NUTRITION_DISCLAIMER}"), nutrition_per_100g (calories, protein_g, carbs_g, fat_g, fiber_g, sugar_g), message, recommended_staples.`
    : `Required JSON fields: title, minutes (integer, preparation plus active cooking), servings (integer, number of people it serves), ingredients (array of ${ingredientContract}), steps (array of strings), nutrition_disclaimer (exactly: "${NUTRITION_DISCLAIMER}"), nutrition_per_100g (calories, protein_g, carbs_g, fat_g, fiber_g, sugar_g — a realistic estimate per 100g of the finished, cooked dish).`;

  const system = `You are a culinary assistant. Respond with JSON only. No medical claims. Respect allergens — they are safety-critical, never include an avoided allergen.
Use the structured meal_preferences values as soft cooking preferences. Do not treat custom preferences as allergy or safety rules; never let them override allergens or other hard restrictions.${goalSoftInstruction(preferences.goals)}
${contract}
${CULINARY_RULES}${flavorInstruction}${pantryModeInstruction}${safetyDirective}${useSoonInstruction}${servingsInstruction}${keywordInstruction}${combinedInstruction}${strictAllergenInstruction}${excludedTitlesInstruction}${strictExcludedTitleInstruction}${culinaryRetryInstruction}`;

  const user = JSON.stringify({
    pantry: ingredients,
    available_spices: availableSpices,
    preferences,
    servings,
    dietary_keywords: keywordLabels,
    pantry_mode: pantryMode,
    use_soon_only: useSoonOnly,
    excluded_titles: excludedTitles,
  });

  const effort = recipeReasoningEffort();
  const payload = await completeChat(apiKey, effort, effort !== 'low', {
    model: recipeModel(),
    reasoning_effort: effort,
    max_completion_tokens: MAX_COMPLETION_TOKENS,
    response_format: strictPantry ? PANTRY_ONLY_RESPONSE_FORMAT : RECIPE_RESPONSE_FORMAT,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
  });

  const content = completionText(payload?.choices?.[0]?.message?.content);
  if (!content) throw new MealProxyError('GENERATION_FAILED', 502);

  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch (error) {
    if (error instanceof MealProxyError) throw error;
    throw new MealProxyError('GENERATION_FAILED', 502);
  }

  const normalized = withNormalizedIngredients(parsed);
  if (pantryMode === 'pantry_only') {
    const modelResult = pantryOnlyModelSchema.safeParse(normalized);
    if (!modelResult.success) return insufficientFromPantry(ingredients, viabilityOptions(preferences, avoidanceTerms), avoidanceTerms);
    return coercePantryOnlyModel(
      modelResult.data,
      ingredients,
      viabilityOptions(preferences, avoidanceTerms),
      servings,
      avoidanceTerms,
    );
  }

  const modelResult = recipeModelSchema.safeParse(normalized);
  if (!modelResult.success) throw new MealProxyError('GENERATION_FAILED', 502);
  const recipe = normalizeRecipe(modelResult.data, servings);
  if (!recipe) {
    throw new MealProxyError('GENERATION_FAILED', 502);
  }
  return { status: 'success', recipe };
}

function completionText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .map((part) => {
      if (typeof part === 'string') return part;
      if (part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string') {
        return (part as { text: string }).text;
      }
      return '';
    })
    .join('');
}

type MealProxyErrorCode =
  | 'QUOTA_EXCEEDED'
  | 'TIMEOUT'
  | 'GENERATION_FAILED'
  | 'PREFERENCES_UNAVAILABLE'
  | 'ALLERGEN_VIOLATION'
  | 'GENERATION_IN_PROGRESS';

class MealProxyError extends Error {
  readonly code: MealProxyErrorCode;
  readonly status: number;

  constructor(code: MealProxyErrorCode, status: number) {
    super(code);
    this.name = 'MealProxyError';
    this.code = code;
    this.status = status;
  }
}

function mealProxyErrorResponse(error: MealProxyError): Response {
  return new Response(JSON.stringify({ error: error.code, code: error.code }), {
    status: error.status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function isUpstreamQuota(status: number, body: string): boolean {
  if (status === 429 || status === 402) return true;
  return /insufficient_quota|rate_limit|quota exceeded/i.test(body);
}

async function completeChat(
  apiKey: string,
  effort: string,
  allowFallback: boolean,
  body: Record<string, unknown>,
): Promise<{ choices?: Array<{ message?: { content?: unknown } }> }> {
  try {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      signal: AbortSignal.timeout(OPENAI_TIMEOUT_MS),
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ...body, reasoning_effort: effort }),
    });

    if (!res.ok) {
      const errText = await res.text();
      if (allowFallback && res.status === 400 && /reasoning/i.test(errText)) {
        return completeChat(apiKey, 'low', false, body);
      }
      if (isUpstreamQuota(res.status, errText)) {
        throw new MealProxyError('QUOTA_EXCEEDED', 429);
      }
      throw new MealProxyError('GENERATION_FAILED', 502);
    }

    return await res.json();
  } catch (error) {
    if (error instanceof MealProxyError) throw error;
    if (isTimeoutError(error)) {
      if (allowFallback) return completeChat(apiKey, 'low', false, body);
      throw new MealProxyError('TIMEOUT', 504);
    }
    throw new MealProxyError('GENERATION_FAILED', 502);
  }
}

async function enforceCulinaryRules(
  recipe: RecipeBody,
  ingredients: string[],
  preferences: Record<string, unknown>,
  servings: number | undefined,
  keywords: string[],
  pantryMode: PantryMode,
  useSoonOnly: boolean,
  excludedTitles: string[],
  allergenRestrictions: string[],
): Promise<GeneratedMeal> {
  const violations = findCulinaryViolations(recipe);
  if (violations.length === 0) return { status: 'success', recipe };

  const generated = await callOpenAI(
    ingredients,
    preferences,
    servings,
    keywords,
    pantryMode,
    useSoonOnly,
    excludedTitles,
    false,
    allergenRestrictions,
    false,
    true,
    violations,
  );
  if (generated.status === 'insufficient_ingredients') return generated;

  let next = generated.recipe;
  if (isExcludedTitle(next.title, excludedTitles)) {
    throw new Error('EXCLUDED_TITLE_REPEATED');
  }
  if (allergenRestrictions.length > 0) {
    const allergenHits = findAllergenViolations(recipeAllergenTextFields(next), allergenRestrictions);
    if (allergenHits.length > 0) throw new Error('ALLERGEN_VIOLATION');
  }
  if (findCulinaryViolations(next).length > 0) {
    next = stripUnusedIngredients(next);
  }
  return { status: 'success', recipe: next };
}

async function callOpenAIWithAllergenGuard(
  ingredients: string[],
  preferences: Record<string, unknown>,
  servings: number | undefined,
  keywords: string[],
  pantryMode: PantryMode,
  useSoonOnly = false,
  excludedTitles: string[] = [],
): Promise<GeneratedMeal> {
  const allergenRestrictions = collectAvoidanceTerms(preferences);

  let generated = await callOpenAI(
    ingredients,
    preferences,
    servings,
    keywords,
    pantryMode,
    useSoonOnly,
    excludedTitles,
    false,
    allergenRestrictions,
  );
  if (generated.status === 'insufficient_ingredients') return generated;

  let recipe = generated.recipe;
  if (isExcludedTitle(recipe.title, excludedTitles)) {
    generated = await callOpenAI(
      ingredients,
      preferences,
      servings,
      keywords,
      pantryMode,
      useSoonOnly,
      excludedTitles,
      false,
      allergenRestrictions,
      true,
    );
    if (generated.status === 'insufficient_ingredients') return generated;
    recipe = generated.recipe;
    if (isExcludedTitle(recipe.title, excludedTitles)) {
      throw new Error('EXCLUDED_TITLE_REPEATED');
    }
  }

  if (allergenRestrictions.length === 0) {
    return enforceCulinaryRules(
      recipe,
      ingredients,
      preferences,
      servings,
      keywords,
      pantryMode,
      useSoonOnly,
      excludedTitles,
      allergenRestrictions,
    );
  }

  let violations = findAllergenViolations(recipeAllergenTextFields(recipe), allergenRestrictions);
  if (violations.length === 0) {
    return enforceCulinaryRules(
      recipe,
      ingredients,
      preferences,
      servings,
      keywords,
      pantryMode,
      useSoonOnly,
      excludedTitles,
      allergenRestrictions,
    );
  }

  generated = await callOpenAI(
    ingredients,
    preferences,
    servings,
    keywords,
    pantryMode,
    useSoonOnly,
    excludedTitles,
    true,
    allergenRestrictions,
  );
  if (generated.status === 'insufficient_ingredients') return generated;
  recipe = generated.recipe;
  if (isExcludedTitle(recipe.title, excludedTitles)) {
    throw new Error('EXCLUDED_TITLE_REPEATED');
  }
  violations = findAllergenViolations(recipeAllergenTextFields(recipe), allergenRestrictions);
  if (violations.length > 0) {
    throw new Error('ALLERGEN_VIOLATION');
  }
  return enforceCulinaryRules(
    recipe,
    ingredients,
    preferences,
    servings,
    keywords,
    pantryMode,
    useSoonOnly,
    excludedTitles,
    allergenRestrictions,
  );
}

function payloadTooLargeResponse(): Response {
  return new Response(JSON.stringify({ error: 'payload_too_large', code: 'payload_too_large' }), {
    status: 400,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function mealRequestListsTooLarge(body: unknown): boolean {
  if (!body || typeof body !== 'object') return false;
  const record = body as Record<string, unknown>;
  const preferences =
    record.preferences && typeof record.preferences === 'object' && !Array.isArray(record.preferences)
      ? (record.preferences as Record<string, unknown>)
      : {};
  const extra =
    record.extra_restrictions &&
    typeof record.extra_restrictions === 'object' &&
    !Array.isArray(record.extra_restrictions)
      ? (record.extra_restrictions as Record<string, unknown>)
      : {};
  const lists: unknown[] = [
    preferences.allergens,
    preferences.diet,
    preferences.excluded_ingredients,
    record.excludedIngredients,
  ];
  for (const value of Object.values(extra)) {
    if (Array.isArray(value)) lists.push(value);
  }
  return lists.some((list) => boundedRequestStrings(list) === null);
}

Deno.serve(async (req) => {
  const requestId = newRequestId();
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'method_not_allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userError } = await userClient.auth.getUser();
    if (userError || !userData.user) {
      return new Response(JSON.stringify({ error: 'unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const userId = userData.user.id;
    const admin = createClient(supabaseUrl, serviceRoleKey);

    const body = await req.json();
    const pantryItems = parsePantryIngredients(body.ingredients);
    // Size refusal is before the preferences read and before reserveMealGeneration.
    if (pantryItems === null || mealRequestListsTooLarge(body)) {
      return payloadTooLargeResponse();
    }
    const preferences = sanitizePreferences(body.preferences);
    const forceRefresh = body.forceRefresh === true;
    const servings = sanitizeServings(body.servings);
    const keywords = sanitizeKeywords(body.keywords);
    const useSoonOnly = body.use_soon_only === true;
    const pantryMode = sanitizePantryMode(body.pantry_mode);
    const excludedTitles = sanitizeExcludedTitles(body.excluded_titles);
    // Premium: locally-selected child/baby profile restrictions.
    const extraRestrictions: Record<string, unknown> =
      body.extra_restrictions && typeof body.extra_restrictions === 'object' ? body.extra_restrictions : {};
    // Premium: an active "Share a dinner" session id whose combined restrictions to fold in.
    const sharedPreferences: Record<string, unknown> =
      body.shared_preferences && typeof body.shared_preferences === 'object' ? body.shared_preferences : {};
    // Generation and its allergen post-check read only `preferences`, so the
    // profile exclusions must live there too, not only in extraRestrictions.
    const excludedIngredients = requestExcludedIngredients(
      body.excludedIngredients,
      extraRestrictions.excludedIngredients,
    );
    if (excludedIngredients.length > 0) preferences.excluded_ingredients = excludedIngredients;

    if (pantryItems.length === 0) {
      return new Response(JSON.stringify({ error: 'ingredients_required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    let prefRow: { allergens?: unknown; diet_tags?: unknown; prefs_json?: unknown } | null = null;
    try {
      const { data, error } = await admin
        .from('preferences')
        .select('allergens, diet_tags, prefs_json')
        .eq('user_id', userId)
        .maybeSingle();
      if (error) throw new MealProxyError('PREFERENCES_UNAVAILABLE', 503);
      prefRow = data ?? null;
    } catch (error) {
      if (error instanceof MealProxyError) throw error;
      throw new MealProxyError('PREFERENCES_UNAVAILABLE', 503);
    }

    const mergedRestrictions = mergeStoredRestrictions(
      {
        allergens: Array.isArray(preferences.allergens) ? (preferences.allergens as string[]) : [],
        diet: Array.isArray(preferences.diet) ? (preferences.diet as string[]) : [],
      },
      {
        ok: true,
        row: prefRow
          ? {
              allergens: Array.isArray(prefRow.allergens) ? (prefRow.allergens as string[]) : [],
              diet_tags: Array.isArray(prefRow.diet_tags) ? (prefRow.diet_tags as string[]) : [],
            }
          : null,
      },
    );
    preferences.allergens = mergedRestrictions.allergens;
    preferences.diet = mergedRestrictions.diet;

    const tier = await resolvePlanTier(admin, userId);
    const combinedRestrictions = await resolveCombinedRestrictions(
      admin,
      userId,
      tier,
      extraRestrictions,
      sharedPreferences,
    );
    if (combinedRestrictions) {
      preferences.combined_restrictions = combinedRestrictions;
    }
    const avoidanceTerms = collectAvoidanceTerms(preferences, extraRestrictions);
    const bodyPreferences =
      body.preferences && typeof body.preferences === 'object'
        ? (body.preferences as Record<string, unknown>)
        : {};
    const prefsJson =
      prefRow?.prefs_json && typeof prefRow.prefs_json === 'object'
        ? (prefRow.prefs_json as Record<string, unknown>)
        : {};
    const ignoredSpiceLabels = Array.isArray(preferences.available_spices)
      ? (preferences.available_spices as string[])
      : [];
    preferences.available_spices = filterAvailableSpices(
      labelsForSpiceIds(
        [...spiceRackIds(prefsJson.spice_rack), ...spiceRackIds(bodyPreferences.spice_rack)],
        canonicalGroupsFor(avoidanceTerms),
        ignoredSpiceLabels,
      ),
      avoidanceTerms,
    );

    const filteredPantry = filterSafePantry(pantryItems, avoidanceTerms);
    logExcludedPantry(filteredPantry.excluded);
    const safeNames = filteredPantry.safe.map((item) => item.name);
    const pantryOptions = viabilityOptions(preferences, avoidanceTerms);
    const mealSource = readMealSource(body.source);
    if (mealSource === 'invalid') {
      return new Response(JSON.stringify({ error: 'invalid_source' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    const poolEnabled = await isUserInPoolRollout(userId, Deno.env.get('RECIPE_POOL_ROLLOUT_PERCENT'));
    // Fixed before the locked reservation. A share id counts even when the
    // shared restrictions are empty, so parallel family requests cannot all
    // pass a limit that is one slot from full.
    const shareId = typeof sharedPreferences.share_id === 'string' ? sharedPreferences.share_id.trim() : '';
    const usesFamilyContext = hasLocalFamilyRestrictions(extraRestrictions) || shareId.length > 0;
    if (mealSource === 'pool') {
      return await servePoolRecipe(admin, {
        userId,
        idempotencyKey: req.headers.get('x-idempotency-key'),
        requestedSessionId: body.sessionId,
        poolEnabled,
        pantryNames: safeNames,
        pantryMode,
        useSoon: useSoonOnly,
        preferences,
        keywords,
        familyContext: usesFamilyContext,
        avoidanceTerms,
        quota: mealQuota(tier, usesFamilyContext, new Date()),
        quotaExceeded: (detail) => poolQuotaResponse(tier, detail),
      });
    }
    // Early pantry refusal is before reservation, so it does not count.
    if (pantryMode === 'pantry_only' && !assessPantryViability(safeNames, pantryOptions).viable) {
      return insufficientHttp(insufficientFromPantry(safeNames, pantryOptions, avoidanceTerms), poolEnabled);
    }

    const rawIdempotencyKey = req.headers.get('x-idempotency-key');
    const idempotencyKey = rawIdempotencyKey && rawIdempotencyKey.trim() ? rawIdempotencyKey.trim() : null;
    const reservation = await reserveMealGeneration(admin, userId, tier, usesFamilyContext, idempotencyKey);
    if (reservation.outcome === 'quota_exceeded') return mealQuotaResponse(tier, reservation);
    if (reservation.outcome === 'in_progress') throw new MealProxyError('GENERATION_IN_PROGRESS', 409);
    if (reservation.outcome === 'existing_failed') throw new MealProxyError('GENERATION_FAILED', 500);
    if (reservation.outcome === 'replay') {
      return await replayStoredRecipe(
        admin,
        reservation.recipeId,
        avoidanceTerms,
        pantryMode,
        safeNames,
        pantryOptions,
        poolEnabled,
      );
    }

    return await runMeteredWork(
      async () => {
        const cacheKey = await computeCacheKey(
          safeNames,
          preferences,
          servings,
          keywords,
          pantryMode,
          useSoonOnly,
          excludedTitles,
        );
        // forceRefresh bypasses the cache lookup. The reservation above already
        // counted this call, including when the recipe is served from cache.
        const { data: cached } = forceRefresh
          ? { data: null }
          : await admin.from('recipes').select('id, title, body_json').eq('cache_key', cacheKey).maybeSingle();

        // Defensive guard for rows written by older function versions or a
        // collision in legacy cache data: never return a title the caller excluded.
        let usableCached =
          cached && !isExcludedTitle(String(cached.title ?? ''), excludedTitles) ? cached : null;

        let recipeId: string | undefined;
        let recipeBody: RecipeBody | undefined;
        let tokensPrompt: number | null = null;
        let tokensCompletion: number | null = null;
        let servedFromCache = false;

        if (usableCached) {
          const cachedRow = usableCached;
          const stored = cachedRow.body_json as RecipeBody;
          if (recipeViolatesRestrictions(stored, avoidanceTerms)) {
            usableCached = null;
          } else if (pantryMode === 'pantry_only' && !recipeIsViable(stored)) {
            return {
              ok: false,
              value: insufficientHttp(insufficientFromPantry(safeNames, pantryOptions, avoidanceTerms), poolEnabled),
            };
          } else {
            servedFromCache = true;
            recipeId = cachedRow.id;
            recipeBody = stored;
          }
        }
        if (!servedFromCache) {
          const generated = await callOpenAIWithAllergenGuard(
            safeNames,
            preferences,
            servings,
            keywords,
            pantryMode,
            useSoonOnly,
            excludedTitles,
          );
          if (generated.status === 'insufficient_ingredients') {
            return { ok: false, value: insufficientHttp(generated, poolEnabled) };
          }
          recipeBody = generated.recipe;
          if (pantryMode === 'pantry_only' && !recipeIsViable(recipeBody)) {
            return {
              ok: false,
              value: insufficientHttp(insufficientFromPantry(safeNames, pantryOptions, avoidanceTerms), poolEnabled),
            };
          }
          // Upsert (not insert) so a forceRefresh re-generation for the same
          // inputs overwrites the existing cache row instead of failing on the
          // unique cache_key constraint.
          const { data: upserted, error: upsertError } = await admin
            .from('recipes')
            .upsert(
              {
                cache_key: cacheKey,
                title: recipeBody.title,
                body_json: recipeBody,
                model: recipeModel(),
              },
              { onConflict: 'cache_key' },
            )
            .select('id')
            .single();

          if (upsertError) throw upsertError;
          recipeId = upserted.id;
        }

        if (!recipeId || !recipeBody) throw new MealProxyError('GENERATION_FAILED', 500);

        if (Deno.env.get('RECIPE_POOL_SHADOW') === 'on') {
          try {
            scheduleRecipePoolShadow(admin, {
              userId,
              planTier: tier,
              pantryNames: safeNames,
              pantryMode,
              useSoon: useSoonOnly,
              preferences,
              keywords,
              familyContext: usesFamilyContext,
              servedSource: servedFromCache ? 'ai_cache' : 'ai_generated',
              cacheKey,
            });
          } catch {
            console.error('recipe_pool_shadow_failed');
          }
        }

        // New generations only. The id is fixed now so the response does not wait for
        // the draft write; a capped or failed ingest leaves it pointing at nothing.
        let poolRecipeId: string | undefined;
        const aiDraftCap = parseDailyCap(Deno.env.get('RECIPE_POOL_AI_DRAFT_DAILY_CAP'));
        if (!servedFromCache && aiDraftCap != null) {
          const draftId = crypto.randomUUID();
          try {
            scheduleRecipePoolIngest(admin, {
              poolRecipeId: draftId,
              userId,
              cacheKey,
              model: recipeModel(),
              promptVersion: PROMPT_VERSION,
              dailyCap: aiDraftCap,
              recipe: recipeBody,
              customText: hasCustomMealText(preferences),
              childProfile: hasLocalFamilyRestrictions(extraRestrictions),
              familyShare: shareId.length > 0,
            });
            poolRecipeId = draftId;
          } catch {
            console.error('recipe_pool_ingest_failed');
          }
        }

        return {
          ok: true,
          value: new Response(
            JSON.stringify({
              status: 'success',
              ...recipeBody,
              id: recipeId,
              cached: servedFromCache,
              poolEnabled,
              ...(poolRecipeId ? { poolRecipeId } : {}),
            }),
            { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
          ),
          patch: {
            recipe_id: recipeId,
            prompt_hash: cacheKey.slice(0, 32),
            tokens_prompt: tokensPrompt,
            tokens_completion: tokensCompletion,
          },
        };
      },
      (status, patch) =>
        finalizeReservation(status, patch, (values) =>
          admin.from('meal_generations').update(values).eq('id', reservation.id),
        ),
    );
  } catch (err) {
    if (err instanceof Response) return err;
    if (err instanceof PayloadTooLargeError) return payloadTooLargeResponse();
    if (err instanceof MealProxyError) return mealProxyErrorResponse(err);
    if (isTimeoutError(err)) return mealProxyErrorResponse(new MealProxyError('TIMEOUT', 504));
    return unexpectedErrorResponse(err, requestId, corsHeaders);
  }
});
