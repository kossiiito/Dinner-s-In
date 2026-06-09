/**
 * Supabase Edge Function: AI meal/recipe proxy (OpenAI server-side only).
 *
 * Production checklist (stub — implement before launch):
 * - Verify JWT via createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { global: { headers: { Authorization }}}).
 * - Load plan tier from `subscriptions` + RevenueCat webhook mirror; fallback `free`.
 * - Enforce rate limits per plan (see docs/PRODUCT_AND_ENGINEERING.md §10, §13):
 *   - free: e.g. 3 generations/day, 15/month; premium: higher caps but NEVER "unlimited".
 * - Idempotency: require header `x-idempotency-key` (UUID); upsert check on `meal_generations`.
 * - Cache: compute `cache_key = sha256(normalized_ingredients + sorted_prefs)`; return existing `recipes` row if hit.
 * - Call OpenAI with JSON schema mode; validate output; persist `recipes` + `meal_generations`.
 * - Meter tokens; alert if p95 cost drifts above target margin.
 */
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-idempotency-key',
};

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

  // const idempotencyKey = req.headers.get('x-idempotency-key');
  // TODO: parse body { pantrySnapshot, preferences, intent }

  return new Response(
    JSON.stringify({
      stub: true,
      message: 'Wire OpenAI + quota checks here. Never expose OPENAI_API_KEY to clients.',
    }),
    { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
  );
});
