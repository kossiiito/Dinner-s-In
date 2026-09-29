/**
 * Supabase Edge Function: AI meal/recipe proxy (OpenAI server-side only).
 */
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'jsr:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-idempotency-key',
};

const MODEL = 'gpt-5-nano';
const MODEL_VERSION = 'gpt-5-nano';
const PROMPT_VERSION = 'v2';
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
  ingredients: Array<{ name: string; amount: number; unit: string; from_pantry?: boolean }>;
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
  cuisine: ['American', 'Italian', 'Mexican', 'Asian', 'Mediterranean', 'Middle Eastern', 'Bulgarian'],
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

function sanitizePreferences(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object') return {};
  const source = value as Record<string, unknown>;
  return {
    diet: dedupeStrings(source.diet),
    allergens: dedupeStrings(source.allergens),
    goals: dedupeStrings(source.goals),
    meal_preferences: sanitizeMealPreferences(source.meal_preferences),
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
  const payload = `${normalizeIngredients(ingredients)}|${prefs}|${servings ?? ''}|${kw}|${pantryMode}|useSoon:${useSoonOnly}|excluded:${excluded}|${MODEL_VERSION}|${PROMPT_VERSION}`;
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

function normalizeRecipe(json: unknown, requestedServings: number | undefined): RecipeBody | null {
  if (!isValidRecipe(json)) return null;
  const servings = sanitizeServings((json as RecipeBody).servings) ?? requestedServings;
  return {
    ...json,
    nutrition_disclaimer: NUTRITION_DISCLAIMER,
    nutrition_per_100g: normalizeNutrition((json as RecipeBody).nutrition_per_100g),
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

function dedupeStrings(values: unknown): string[] {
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
  const allergens = dedupeStrings(extraRestrictions.allergies ?? extraRestrictions.allergens);
  const dislikes = dedupeStrings(extraRestrictions.dislikes);
  const likes = dedupeStrings(extraRestrictions.likes);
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

async function countGenerations(
  admin: ReturnType<typeof createClient>,
  userId: string,
  since: Date,
  familyOnly = false,
): Promise<number> {
  let query = admin
    .from('meal_generations')
    .select('*', { count: 'exact', head: true })
    .eq('user_id', userId)
    .gte('created_at', since.toISOString());

  if (familyOnly) {
    query = query.eq('uses_family_context', true);
  }

  const { count, error } = await query;
  if (error) throw error;
  return count ?? 0;
}

function hasLocalFamilyRestrictions(extraRestrictions: Record<string, unknown>): boolean {
  return (
    dedupeStrings(extraRestrictions.allergies ?? extraRestrictions.allergens).length > 0 ||
    dedupeStrings(extraRestrictions.dislikes).length > 0 ||
    dedupeStrings(extraRestrictions.likes).length > 0
  );
}

// Daily/monthly quota windows are calendar boundaries in Europe/Sofia (the
// app's primary market), not UTC — UTC midnight lands at 02:00-03:00 Sofia
// time, which would make the "daily reset" feel 2-3 hours late/early for
// users. `sofiaOffsetMinutes` derives the current UTC offset (handles the
// EET/EEST DST switch automatically) so the boundary is always Sofia local
// midnight / month-start, converted back to the correct UTC instant for the
// `created_at >= X` comparison in `countGenerations`.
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

async function enforceQuota(
  admin: ReturnType<typeof createClient>,
  userId: string,
  tier: PlanTier,
  usesFamilyContext: boolean,
): Promise<void> {
  const limits = QUOTAS[tier];
  const now = new Date();
  const dayStart = sofiaDayStart(now);
  const monthStart = sofiaMonthStart(now);

  const daily = await countGenerations(admin, userId, dayStart);
  const monthly = await countGenerations(admin, userId, monthStart);

  if (daily >= limits.daily) {
    throw new Response(JSON.stringify({ error: 'daily_quota_exceeded', tier, daily, limit: limits.daily }), {
      status: 429,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
  if (monthly >= limits.monthly) {
    throw new Response(JSON.stringify({ error: 'monthly_quota_exceeded', tier, monthly, limit: limits.monthly }), {
      status: 429,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  if (usesFamilyContext && tier === 'free') {
    const familyMonthly = await countGenerations(admin, userId, monthStart, true);
    const familyLimit = FAMILY_FILTERED_MONTHLY.free;
    if (familyMonthly >= familyLimit) {
      throw new Response(
        JSON.stringify({
          error: 'family_filtered_quota_exceeded',
          tier,
          monthly: familyMonthly,
          limit: familyLimit,
        }),
        { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }
  }
}

const USE_SOON_INSTRUCTION =
  'USE-SOON MODE: The pantry list contains ONLY ingredients that expire within a few days. Prioritize using as many of them as possible so they are not wasted. The recipe should center on these expiring items.';

const PANTRY_MODE_INSTRUCTIONS: Record<PantryMode, string> = {
  pantry_only:
    'PANTRY MODE — "Only what I have": Every ingredient in the recipe MUST come from the provided pantry list (plus universal staples: water, salt, pepper, cooking oil). Do NOT include any ingredient the user would need to shop for. Set from_pantry to true for every ingredient. If the pantry is too limited for a great dish, keep the recipe simple rather than adding missing items.',
  mainly_pantry:
    'PANTRY MODE — "Mainly what I have": Prefer using the provided pantry ingredients as the base of the recipe. You may add a small number of missing ingredients (ideally 3 or fewer) if they meaningfully improve the dish. Mark from_pantry accurately per ingredient — true for items in the pantry list, false for anything the user needs to buy.',
  shopping_trip:
    'PANTRY MODE — "I\'ll go shopping": The user plans to go grocery shopping and wants inspiration, not a pantry-clearing recipe. Intentionally design a recipe that mostly requires NEW ingredients the user does not currently have — treat the pantry list only as light flavor inspiration, using at most one or two pantry items if they fit naturally. Mark from_pantry accurately per ingredient (most should be false).',
};

/** BG + EN allergen keyword groups — mirrors client `allergenValidator.ts`. */
const ALLERGEN_KEYWORDS: Record<string, string[]> = {
  peanuts: ['peanut', 'peanuts', 'groundnut', 'фъстък', 'фъстъци'],
  nuts: ['nut', 'nuts', 'almond', 'walnut', 'cashew', 'hazelnut', 'орех', 'орехи', 'бадем', 'лешник'],
  gluten: ['gluten', 'wheat', 'flour', 'bread', 'pasta', 'глютен', 'пшеница', 'брашно', 'хляб'],
  dairy: ['dairy', 'milk', 'cheese', 'butter', 'cream', 'yogurt', 'мляко', 'сирене', 'кашкавал', 'сметана'],
  eggs: ['egg', 'eggs', 'яйце', 'яйца'],
  fish: ['fish', 'salmon', 'tuna', 'cod', 'риба', 'сьомга', 'тон'],
  shellfish: ['shellfish', 'shrimp', 'crab', 'lobster', 'mussel', 'скарид', 'рак', 'миди'],
  soy: ['soy', 'soya', 'tofu', 'соя', 'тофу'],
  sesame: ['sesame', 'tahini', 'сусам', 'тахини'],
};

const ALLERGEN_MIN_TERM = 3;

function normalizeAllergenText(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .normalize('NFD')
    .replace(/\p{M}/gu, '');
}

function findAllergenCanonicalGroup(term: string): string | null {
  const norm = normalizeAllergenText(term);
  for (const [group, synonyms] of Object.entries(ALLERGEN_KEYWORDS)) {
    if (norm.includes(group) || group.includes(norm)) return group;
    for (const synonym of synonyms) {
      const synNorm = normalizeAllergenText(synonym);
      if (norm.includes(synNorm) || synNorm.includes(norm)) return group;
    }
  }
  return null;
}

function expandAllergenTerms(restriction: string): string[] {
  const norm = normalizeAllergenText(restriction);
  if (!norm) return [];
  const terms = new Set<string>([norm]);
  const group = findAllergenCanonicalGroup(norm);
  if (group) {
    terms.add(group);
    for (const synonym of ALLERGEN_KEYWORDS[group]) terms.add(normalizeAllergenText(synonym));
  }
  return Array.from(terms).filter((t) => t.length >= ALLERGEN_MIN_TERM || t.length === norm.length);
}

function allergenTermsMatch(text: string, term: string): boolean {
  if (!text || !term) return false;
  if (term.length < ALLERGEN_MIN_TERM) return text === term || text.split(/\s+/).includes(term);
  return text.includes(term);
}

function findAllergenViolations(ingredients: string[], restrictions: string[]): string[] {
  if (restrictions.length === 0 || ingredients.length === 0) return [];
  const uniqueRestrictions = dedupeStrings(restrictions);
  const violations: string[] = [];
  for (const rawIngredient of ingredients) {
    const ingredient = normalizeAllergenText(rawIngredient);
    if (!ingredient) continue;
    for (const restriction of uniqueRestrictions) {
      const matched = expandAllergenTerms(restriction).some((term) =>
        allergenTermsMatch(ingredient, term),
      );
      if (matched) {
        violations.push(`${restriction} → ${rawIngredient}`);
        break;
      }
    }
  }
  return violations;
}

function recipeAllergenTextFields(recipe: RecipeBody): string[] {
  return [
    ...recipe.ingredients.map((i) => i.name),
    recipe.title,
    ...recipe.steps,
  ].filter(Boolean);
}

function collectAllergenRestrictions(preferences: Record<string, unknown>): string[] {
  const fromPrefs = dedupeStrings(preferences.allergens);
  const combined = preferences.combined_restrictions as CombinedRestrictions | undefined;
  const fromCombined = dedupeStrings(combined?.allergens);
  return dedupeStrings([...fromPrefs, ...fromCombined]);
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
): Promise<RecipeBody> {
  const apiKey = Deno.env.get('OPENAI_API_KEY');
  if (!apiKey) throw new Error('OPENAI_API_KEY not configured');

  const combined = preferences.combined_restrictions as CombinedRestrictions | undefined;
  const combinedInstruction = combined
    ? `\nCombined household/group restrictions to respect (from linked child/baby profiles and/or a "Share a dinner" session with ${combined.member_count || 'multiple'} people): ` +
      `hard-avoid allergens [${combined.allergens.join(', ') || 'none'}]; avoid disliked ingredients when possible [${combined.dislikes.join(', ') || 'none'}]; ` +
      `diet types to honor [${combined.diet_tags.join(', ') || 'none'}]; prefer liked ingredients when possible [${combined.likes.join(', ') || 'none'}]. ` +
      `This recipe must be safe and suitable for EVERYONE in the group — allergens are non-negotiable.`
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
    ? `\nCRITICAL ALLERGEN RETRY: Your previous recipe violated the user's allergen restrictions. Generate a completely different recipe that contains ZERO trace of these allergens in any ingredient, title, or step: [${allergenRestrictionsForStrict.join(', ')}]. Double-check every ingredient name.`
    : '';
  const excludedTitlesInstruction =
    excludedTitles.length > 0
      ? `\nEXCLUDED TITLES — HARD RULE: You MUST NOT use any title from this list, including with different capitalization or spacing. Create a meaningfully different dish and choose a new title: [${excludedTitles.join(', ')}].`
      : '';
  const strictExcludedTitleInstruction = strictExcludedTitleRetry
    ? '\nCRITICAL TITLE RETRY: Your previous title was excluded. Generate a completely different recipe and title; verify the title is not in the excluded list before responding.'
    : '';

  const system = `You are a culinary assistant. Respond with JSON only. No medical claims. Respect allergens — they are safety-critical, never include an avoided allergen.
Use the structured meal_preferences values as soft cooking preferences. Do not treat custom preferences as allergy or safety rules; never let them override allergens or other hard restrictions.
Required JSON fields: title, minutes (integer), servings (integer, number of people it serves),
ingredients (array of {name, amount, unit, from_pantry}), steps (array of strings),
nutrition_disclaimer (exactly: "${NUTRITION_DISCLAIMER}"),
    nutrition_per_100g (object with numeric fields: calories, protein_g, carbs_g, fat_g, and optionally fiber_g, sugar_g —
your best estimate of nutrition per 100g of the finished, cooked dish).${pantryModeInstruction}${useSoonInstruction}${servingsInstruction}${keywordInstruction}${combinedInstruction}${strictAllergenInstruction}${excludedTitlesInstruction}${strictExcludedTitleInstruction}`;

  const user = JSON.stringify({
    pantry: ingredients,
    preferences,
    servings,
    dietary_keywords: keywordLabels,
    pantry_mode: pantryMode,
    use_soon_only: useSoonOnly,
    excluded_titles: excludedTitles,
  });

  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: MODEL,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`OpenAI error: ${res.status} ${errText}`);
  }

  const payload = await res.json();
  const content = payload?.choices?.[0]?.message?.content;
  if (!content) throw new Error('Empty OpenAI response');

  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw new Error('OpenAI returned non-JSON content');
  }

  const recipe = normalizeRecipe(parsed, servings);
  if (!recipe) {
    throw new Error('Invalid recipe JSON from model');
  }
  return recipe;
}

async function callOpenAIWithAllergenGuard(
  ingredients: string[],
  preferences: Record<string, unknown>,
  servings: number | undefined,
  keywords: string[],
  pantryMode: PantryMode,
  useSoonOnly = false,
  excludedTitles: string[] = [],
): Promise<RecipeBody> {
  const allergenRestrictions = collectAllergenRestrictions(preferences);

  let recipe = await callOpenAI(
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

  if (isExcludedTitle(recipe.title, excludedTitles)) {
    recipe = await callOpenAI(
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
    if (isExcludedTitle(recipe.title, excludedTitles)) {
      throw new Error('EXCLUDED_TITLE_REPEATED');
    }
  }

  if (allergenRestrictions.length === 0) return recipe;

  let violations = findAllergenViolations(recipeAllergenTextFields(recipe), allergenRestrictions);
  if (violations.length === 0) return recipe;

  recipe = await callOpenAI(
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
  if (isExcludedTitle(recipe.title, excludedTitles)) {
    throw new Error('EXCLUDED_TITLE_REPEATED');
  }
  violations = findAllergenViolations(recipeAllergenTextFields(recipe), allergenRestrictions);
  if (violations.length > 0) {
    throw new Error('ALLERGEN_VIOLATION');
  }
  return recipe;
}

/**
 * Best-effort dish photo lookup via Unsplash (requires the `UNSPLASH_ACCESS_KEY`
 * Supabase secret). Returns null (never throws) when the key is missing or the
 * request fails, so image lookup failures never block recipe generation.
 */
async function fetchDishImageUrl(title: string): Promise<string | null> {
  const accessKey = Deno.env.get('UNSPLASH_ACCESS_KEY');
  if (!accessKey || !title.trim()) return null;

  try {
    const url = `https://api.unsplash.com/search/photos?query=${encodeURIComponent(title)}&per_page=1&orientation=landscape`;
    const res = await fetch(url, {
      headers: { Authorization: `Client-ID ${accessKey}` },
    });
    if (!res.ok) return null;

    const payload = await res.json();
    const first = payload?.results?.[0];
    const photoUrl: string | undefined = first?.urls?.regular ?? first?.urls?.small;
    return typeof photoUrl === 'string' ? photoUrl : null;
  } catch {
    return null;
  }
}

/**
 * Ensures a recipe has an `image_url`, fetching it once and persisting the
 * result on the cached `recipes` row so future cache hits (and Favorites)
 * reuse the same image instead of re-querying Unsplash on every read.
 */
async function ensureRecipeImage(
  admin: ReturnType<typeof createClient>,
  recipeId: string,
  recipeBody: RecipeBody,
): Promise<RecipeBody> {
  if (recipeBody.image_url) return recipeBody;

  const imageUrl = await fetchDishImageUrl(recipeBody.title);
  if (!imageUrl) return recipeBody;

  const updated: RecipeBody = { ...recipeBody, image_url: imageUrl };
  await admin
    .from('recipes')
    .update({ body_json: updated })
    .eq('id', recipeId)
    .then(() => undefined, () => undefined);
  return updated;
}

Deno.serve(async (req) => {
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
    const ingredients: string[] = Array.isArray(body.ingredients) ? body.ingredients : [];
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

    if (ingredients.length === 0) {
      return new Response(JSON.stringify({ error: 'ingredients_required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const idempotencyKey = req.headers.get('x-idempotency-key');
    if (idempotencyKey) {
      const { data: existingGen } = await admin
        .from('meal_generations')
        .select('recipe_id')
        .eq('user_id', userId)
        .eq('idempotency_key', idempotencyKey)
        .maybeSingle();

      if (existingGen?.recipe_id) {
        const { data: recipe } = await admin
          .from('recipes')
          .select('id, body_json')
          .eq('id', existingGen.recipe_id)
          .single();

        if (recipe) {
          const bodyJson = await ensureRecipeImage(admin, recipe.id, recipe.body_json as RecipeBody);
          return new Response(
            JSON.stringify({ ...bodyJson, id: recipe.id, cached: true }),
            { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
          );
        }
      }
    }

    const tier = await resolvePlanTier(admin, userId);

    const hasLocalFamily = hasLocalFamilyRestrictions(extraRestrictions);
    const shareIdEarly =
      typeof sharedPreferences.share_id === 'string' ? sharedPreferences.share_id.trim() : '';
    const usesFamilyContext = hasLocalFamily || Boolean(shareIdEarly);

    await enforceQuota(admin, userId, tier, usesFamilyContext);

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
    const recordedFamilyContext = usesFamilyContext || combinedRestrictions != null;

    const cacheKey = await computeCacheKey(
      ingredients,
      preferences,
      servings,
      keywords,
      pantryMode,
      useSoonOnly,
      excludedTitles,
    );
    // forceRefresh bypasses the cache lookup entirely so the user always gets a
    // fresh OpenAI generation (still subject to quota below), even when the
    // inputs hash to a cache entry that already exists.
    const { data: cached } = forceRefresh
      ? { data: null }
      : await admin.from('recipes').select('id, title, body_json').eq('cache_key', cacheKey).maybeSingle();

    // Defensive guard for rows written by older function versions or a
    // collision in legacy cache data: never return a title the caller excluded.
    const usableCached =
      cached && !isExcludedTitle(String(cached.title ?? ''), excludedTitles) ? cached : null;

    let recipeId: string;
    let recipeBody: RecipeBody;
    let tokensPrompt: number | null = null;
    let tokensCompletion: number | null = null;

    if (usableCached) {
      recipeId = usableCached.id;
      recipeBody = usableCached.body_json as RecipeBody;
      recipeBody = await ensureRecipeImage(admin, recipeId, recipeBody);
    } else {
      recipeBody = await callOpenAIWithAllergenGuard(
        ingredients,
        preferences,
        servings,
        keywords,
        pantryMode,
        useSoonOnly,
        excludedTitles,
      );
      // Fetch the dish photo once up front so it lands in the cached row
      // below — later cache hits (and Favorites) reuse it, no re-fetching.
      const imageUrl = await fetchDishImageUrl(recipeBody.title);
      if (imageUrl) recipeBody = { ...recipeBody, image_url: imageUrl };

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
            model: MODEL,
          },
          { onConflict: 'cache_key' },
        )
        .select('id')
        .single();

      if (upsertError) throw upsertError;
      recipeId = upserted.id;
    }

    const { error: genError } = await admin.from('meal_generations').insert({
      user_id: userId,
      recipe_id: recipeId,
      prompt_hash: cacheKey.slice(0, 32),
      plan_tier: tier,
      idempotency_key: idempotencyKey,
      tokens_prompt: tokensPrompt,
      tokens_completion: tokensCompletion,
      uses_family_context: recordedFamilyContext,
    });

    if (genError && !genError.message.includes('duplicate')) {
      throw genError;
    }

    return new Response(
      JSON.stringify({ ...recipeBody, id: recipeId, cached: Boolean(usableCached) }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  } catch (err) {
    if (err instanceof Response) return err;
    const message = err instanceof Error ? err.message : 'internal_error';
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
