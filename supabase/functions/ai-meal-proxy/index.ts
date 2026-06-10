/**
 * Supabase Edge Function: AI meal/recipe proxy (OpenAI server-side only).
 */
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'jsr:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-idempotency-key',
};

const MODEL = 'gpt-4o-mini';
const MODEL_VERSION = 'gpt-4o-mini';
const PROMPT_VERSION = 'v1';
const NUTRITION_DISCLAIMER = 'Informational estimate only; not medical advice.';

type PlanTier = 'free' | 'premium';

const QUOTAS: Record<PlanTier, { daily: number; monthly: number }> = {
  free: { daily: 3, monthly: 15 },
  premium: { daily: 20, monthly: 60 },
};

type RecipeBody = {
  title: string;
  minutes?: number;
  ingredients: Array<{ name: string; amount: number; unit: string; from_pantry?: boolean }>;
  steps: string[];
  nutrition_disclaimer: string;
};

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

async function computeCacheKey(
  ingredients: string[],
  preferences: Record<string, unknown>,
): Promise<string> {
  const prefs = JSON.stringify(preferences, Object.keys(preferences).sort());
  const payload = `${normalizeIngredients(ingredients)}|${prefs}|${MODEL_VERSION}|${PROMPT_VERSION}`;
  return sha256(payload);
}

function isValidRecipe(json: unknown): json is RecipeBody {
  if (!json || typeof json !== 'object') return false;
  const r = json as RecipeBody;
  if (typeof r.title !== 'string' || !Array.isArray(r.steps) || !Array.isArray(r.ingredients)) return false;
  if (r.nutrition_disclaimer !== NUTRITION_DISCLAIMER) return false;
  return r.ingredients.every(
    (i) => typeof i.name === 'string' && typeof i.amount === 'number' && typeof i.unit === 'string',
  );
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

async function countGenerations(
  admin: ReturnType<typeof createClient>,
  userId: string,
  since: Date,
): Promise<number> {
  const { count, error } = await admin
    .from('meal_generations')
    .select('*', { count: 'exact', head: true })
    .eq('user_id', userId)
    .gte('created_at', since.toISOString());

  if (error) throw error;
  return count ?? 0;
}

async function enforceQuota(
  admin: ReturnType<typeof createClient>,
  userId: string,
  tier: PlanTier,
): Promise<void> {
  const limits = QUOTAS[tier];
  const now = new Date();
  const dayStart = new Date(now);
  dayStart.setUTCHours(0, 0, 0, 0);
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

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
}

async function callOpenAI(
  ingredients: string[],
  cravings: string,
  preferences: Record<string, unknown>,
): Promise<RecipeBody> {
  const apiKey = Deno.env.get('OPENAI_API_KEY');
  if (!apiKey) throw new Error('OPENAI_API_KEY not configured');

  const system = `You are a culinary assistant. Respond with JSON only. No medical claims. Respect allergens.
Required JSON fields: title, minutes (integer), ingredients (array of {name, amount, unit, from_pantry}),
steps (array of strings), nutrition_disclaimer (exactly: "${NUTRITION_DISCLAIMER}").`;

  const user = JSON.stringify({
    pantry: ingredients,
    cravings,
    preferences,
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
      temperature: 0.7,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`OpenAI error: ${res.status} ${errText}`);
  }

  const payload = await res.json();
  const content = payload?.choices?.[0]?.message?.content;
  if (!content) throw new Error('Empty OpenAI response');

  const parsed = JSON.parse(content);
  if (!isValidRecipe(parsed)) {
    throw new Error('Invalid recipe JSON from model');
  }
  return parsed;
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
    const cravings = typeof body.cravings === 'string' ? body.cravings : '';
    const preferences: Record<string, unknown> =
      body.preferences && typeof body.preferences === 'object' ? body.preferences : {};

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
          const bodyJson = recipe.body_json as RecipeBody;
          return new Response(
            JSON.stringify({ ...bodyJson, id: recipe.id, cached: true }),
            { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
          );
        }
      }
    }

    const tier = await resolvePlanTier(admin, userId);
    await enforceQuota(admin, userId, tier);

    const cacheKey = await computeCacheKey(ingredients, preferences);
    const { data: cached } = await admin.from('recipes').select('id, title, body_json').eq('cache_key', cacheKey).maybeSingle();

    let recipeId: string;
    let recipeBody: RecipeBody;
    let tokensPrompt: number | null = null;
    let tokensCompletion: number | null = null;

    if (cached) {
      recipeId = cached.id;
      recipeBody = cached.body_json as RecipeBody;
    } else {
      recipeBody = await callOpenAI(ingredients, cravings, preferences);
      const { data: inserted, error: insertError } = await admin
        .from('recipes')
        .insert({
          cache_key: cacheKey,
          title: recipeBody.title,
          body_json: recipeBody,
          model: MODEL,
        })
        .select('id')
        .single();

      if (insertError) throw insertError;
      recipeId = inserted.id;
    }

    const { error: genError } = await admin.from('meal_generations').insert({
      user_id: userId,
      recipe_id: recipeId,
      prompt_hash: cacheKey.slice(0, 32),
      plan_tier: tier,
      idempotency_key: idempotencyKey,
      tokens_prompt: tokensPrompt,
      tokens_completion: tokensCompletion,
    });

    if (genError && !genError.message.includes('duplicate')) {
      throw genError;
    }

    return new Response(
      JSON.stringify({ ...recipeBody, id: recipeId, cached: Boolean(cached) }),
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
