/**
 * On-demand plated-food illustration for one recipe.
 *
 * A saved picture is returned to anyone who can open the recipe, with no new
 * charge. A new picture counts against the caller: 4 per Sofia month on free,
 * 30 on premium. Those limits match PLAN_LIMITS.illustrationMonthly.
 *
 * Callers must already have a meal generation or a favorite for the recipe.
 * The prompt is built from that recipe's protein, method, and a few visible
 * foods — never from a free-text client prompt.
 */
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'jsr:@supabase/supabase-js@2';

import { buildIllustrationPrompt, type IllustrationRecipe } from './illustrationPrompt.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const BUCKET = 'recipe-illustrations';
const IMAGE_TIMEOUT_MS = 90_000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type PlanTier = 'free' | 'premium';

/** Must match src/shared/constants/planLimits.ts illustrationMonthly. */
const ILLUSTRATION_QUOTAS: Record<PlanTier, number> = {
  free: 4,
  premium: 30,
};

type Admin = ReturnType<typeof createClient>;
type Source = 'recipe' | 'favorite';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function illustrationModel(): string {
  const configured = Deno.env.get('ILLUSTRATION_MODEL')?.trim();
  return configured || 'gpt-image-2.5-flare';
}

function isTimeoutError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const name = (error as { name?: string }).name;
  if (name === 'TimeoutError' || name === 'AbortError') return true;
  const message = (error as { message?: string }).message ?? '';
  return /timed out|timeout/i.test(message);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function readUrl(value: unknown): string | null {
  const record = asRecord(value);
  const url = record?.illustration_url;
  return typeof url === 'string' && url.trim() ? url.trim() : null;
}

function asIllustrationRecipe(value: unknown): IllustrationRecipe | null {
  const record = asRecord(value);
  if (!record || typeof record.title !== 'string' || !record.title.trim()) return null;
  const ingredients = Array.isArray(record.ingredients)
    ? record.ingredients.flatMap((item) => {
        const name = asRecord(item)?.name;
        return typeof name === 'string' && name.trim() ? [{ name: name.trim() }] : [];
      })
    : [];
  const steps = Array.isArray(record.steps)
    ? record.steps.filter((step): step is string => typeof step === 'string' && step.trim().length > 0)
    : [];
  if (ingredients.length === 0 && steps.length === 0) return null;
  return { title: record.title.trim(), ingredients, steps };
}

function sameTitle(left: string, right: string): boolean {
  return left.trim().toLowerCase() === right.trim().toLowerCase();
}

function decodeBase64(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function generateIllustration(prompt: string): Promise<Uint8Array> {
  const apiKey = Deno.env.get('OPENAI_API_KEY');
  if (!apiKey) throw new Error('illustration_failed');

  const res = await fetch('https://api.openai.com/v1/images/generations', {
    method: 'POST',
    signal: AbortSignal.timeout(IMAGE_TIMEOUT_MS),
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: illustrationModel(),
      prompt,
      size: '1536x1024',
      quality: 'medium',
      output_format: 'jpeg',
      output_compression: 80,
    }),
  });
  if (!res.ok) throw new Error('illustration_failed');

  const payload = await res.json();
  const b64 = payload?.data?.[0]?.b64_json;
  if (typeof b64 !== 'string' || !b64) throw new Error('illustration_failed');
  return decodeBase64(b64);
}

async function storeIllustration(admin: Admin, recipeId: string, bytes: Uint8Array): Promise<string> {
  const path = `${recipeId}/${crypto.randomUUID()}.jpg`;
  const { error } = await admin.storage.from(BUCKET).upload(path, new Blob([bytes], { type: 'image/jpeg' }), {
    contentType: 'image/jpeg',
    upsert: false,
  });
  if (error) throw new Error('illustration_failed');

  const { data } = admin.storage.from(BUCKET).getPublicUrl(path);
  if (!data?.publicUrl) throw new Error('illustration_failed');
  return data.publicUrl;
}

async function copyUrlToMatchingSnapshots(
  admin: Admin,
  recipeId: string,
  title: string,
  url: string,
): Promise<void> {
  const { data, error } = await admin.from('favorites').select('id, recipe_snapshot').eq('recipe_id', recipeId);
  if (error) throw new Error('illustration_failed');

  for (const row of data ?? []) {
    const snapshot = asRecord(row.recipe_snapshot);
    if (!snapshot || readUrl(snapshot) || typeof snapshot.title !== 'string' || !sameTitle(snapshot.title, title)) {
      continue;
    }
    const { error: updateError } = await admin
      .from('favorites')
      .update({ recipe_snapshot: { ...snapshot, illustration_url: url } })
      .eq('id', row.id);
    if (updateError) throw new Error('illustration_failed');
  }
}

/** Persist onto the shared recipe only while it is still the dish we illustrated. */
async function saveOnRecipe(admin: Admin, recipeId: string, title: string, url: string): Promise<string> {
  const { data, error } = await admin.from('recipes').select('body_json').eq('id', recipeId).single();
  if (error || !data) throw new Error('illustration_failed');

  const existing = readUrl(data.body_json);
  if (existing) {
    await copyUrlToMatchingSnapshots(admin, recipeId, title, existing);
    return existing;
  }

  const current = asIllustrationRecipe(data.body_json);
  const body = asRecord(data.body_json);
  if (!current || !body || !sameTitle(current.title, title)) return url;

  const { error: updateError } = await admin
    .from('recipes')
    .update({ body_json: { ...body, illustration_url: url } })
    .eq('id', recipeId);
  if (updateError) throw new Error('illustration_failed');

  await copyUrlToMatchingSnapshots(admin, recipeId, title, url);
  return url;
}

type BeginOutcome =
  | { outcome: 'ready'; illustrationUrl: string }
  | { outcome: 'reserved'; id: string }
  | { outcome: 'in_progress' }
  | { outcome: 'quota_exceeded'; monthly: number; limit: number };

function parseBegin(data: unknown): BeginOutcome {
  const parsed = typeof data === 'string' ? JSON.parse(data) as unknown : data;
  const row = asRecord(parsed);
  if (!row) throw new Error('illustration_failed');
  if (row.outcome === 'ready' && typeof row.illustration_url === 'string' && row.illustration_url.trim()) {
    return { outcome: 'ready', illustrationUrl: row.illustration_url.trim() };
  }
  if (row.outcome === 'reserved' && typeof row.id === 'string' && row.id) {
    return { outcome: 'reserved', id: row.id };
  }
  if (row.outcome === 'in_progress') return { outcome: 'in_progress' };
  if (row.outcome === 'quota_exceeded' && typeof row.limit === 'number') {
    return {
      outcome: 'quota_exceeded',
      monthly: typeof row.monthly === 'number' ? row.monthly : row.limit,
      limit: row.limit,
    };
  }
  throw new Error('illustration_failed');
}

async function resolvePlanTier(admin: Admin, userId: string): Promise<PlanTier> {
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

function sofiaOffsetMinutes(date: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Sofia',
    timeZoneName: 'shortOffset',
  }).formatToParts(date);
  const raw = parts.find((part) => part.type === 'timeZoneName')?.value ?? 'GMT+2';
  const match = raw.match(/GMT([+-]\d+)(?::(\d+))?/);
  if (!match) return 120;
  const hours = parseInt(match[1], 10);
  const minutes = match[2] ? parseInt(match[2], 10) : 0;
  return hours * 60 + (hours < 0 ? -minutes : minutes);
}

function sofiaMonthStart(now: Date): Date {
  const offsetMin = sofiaOffsetMinutes(now);
  const sofiaShifted = new Date(now.getTime() + offsetMin * 60_000);
  const monthStartShifted = Date.UTC(sofiaShifted.getUTCFullYear(), sofiaShifted.getUTCMonth(), 1);
  return new Date(monthStartShifted - offsetMin * 60_000);
}

async function beginIllustration(
  admin: Admin,
  userId: string,
  recipeId: string,
  tier: PlanTier,
  claim: boolean,
): Promise<BeginOutcome> {
  const { data, error } = await admin.rpc('begin_recipe_illustration', {
    p_user_id: userId,
    p_recipe_id: recipeId,
    p_plan_tier: tier,
    p_month_start: sofiaMonthStart(new Date()).toISOString(),
    p_monthly_limit: ILLUSTRATION_QUOTAS[tier],
    p_claim: claim,
  });
  if (error) throw new Error('illustration_failed');
  return parseBegin(data);
}

async function finishIllustration(
  admin: Admin,
  usageId: string,
  status: 'succeeded' | 'failed',
): Promise<void> {
  const { error } = await admin.from('recipe_illustration_usage').update({ status }).eq('id', usageId);
  if (error) throw new Error('illustration_failed');
  const { error: claimError } = await admin.from('recipe_illustration_claims').delete().eq('usage_id', usageId);
  if (claimError) throw new Error('illustration_failed');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return jsonResponse({ error: 'method_not_allowed' }, 405);

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
      return jsonResponse({ error: 'illustration_failed' }, 500);
    }

    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return jsonResponse({ error: 'unauthorized' }, 401);

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userError } = await userClient.auth.getUser();
    if (userError || !userData.user) return jsonResponse({ error: 'unauthorized' }, 401);

    const body = await req.json();
    const recipeId = typeof body?.recipe_id === 'string' ? body.recipe_id.trim() : '';
    const source: Source = body?.source === 'favorite' ? 'favorite' : 'recipe';
    if (!UUID_RE.test(recipeId)) return jsonResponse({ error: 'recipe_not_found' }, 404);

    const userId = userData.user.id;
    const admin = createClient(supabaseUrl, serviceRoleKey);

    const [{ data: generations, error: generationError }, { data: favorite, error: favoriteError }, recipeResult] =
      await Promise.all([
        admin.from('meal_generations').select('id').eq('user_id', userId).eq('recipe_id', recipeId).limit(1),
        admin.from('favorites').select('id, recipe_snapshot').eq('user_id', userId).eq('recipe_id', recipeId).maybeSingle(),
        admin.from('recipes').select('id, body_json').eq('id', recipeId).maybeSingle(),
      ]);
    if (generationError || favoriteError || recipeResult.error) {
      return jsonResponse({ error: 'illustration_failed' }, 500);
    }
    if (!recipeResult.data) return jsonResponse({ error: 'recipe_not_found' }, 404);

    const hasGeneration = (generations ?? []).length > 0;
    if (source === 'favorite' && !favorite) return jsonResponse({ error: 'forbidden' }, 403);
    if (!hasGeneration && !favorite) return jsonResponse({ error: 'forbidden' }, 403);

    const live = asIllustrationRecipe(recipeResult.data.body_json);
    const liveUrl = readUrl(recipeResult.data.body_json);
    const snapshot = asRecord(favorite?.recipe_snapshot);
    const saved = snapshot ? asIllustrationRecipe(snapshot) : null;

    if (source === 'favorite') {
      const snapshotUrl = readUrl(snapshot);
      if (snapshotUrl) return jsonResponse({ illustration_url: snapshotUrl });
      if (saved && live && sameTitle(saved.title, live.title) && liveUrl) {
        await copyUrlToMatchingSnapshots(admin, recipeId, live.title, liveUrl);
        return jsonResponse({ illustration_url: liveUrl });
      }
    } else if (liveUrl) {
      return jsonResponse({ illustration_url: liveUrl });
    }

    const subject = source === 'favorite' && saved ? saved : live;
    if (!subject) return jsonResponse({ error: 'illustration_failed' }, 422);

    const privateFavorite = Boolean(
      source === 'favorite' && favorite && snapshot && saved && (!live || !sameTitle(saved.title, live.title)),
    );
    const tier = await resolvePlanTier(admin, userId);
    const begun = await beginIllustration(admin, userId, recipeId, tier, !privateFavorite);
    if (begun.outcome === 'ready') {
      await copyUrlToMatchingSnapshots(admin, recipeId, subject.title, begun.illustrationUrl);
      return jsonResponse({ illustration_url: begun.illustrationUrl });
    }
    if (begun.outcome === 'in_progress') return jsonResponse({ error: 'illustration_in_progress' }, 409);
    if (begun.outcome === 'quota_exceeded') {
      return jsonResponse(
        { error: 'illustration_quota_exceeded', tier, monthly: begun.monthly, limit: begun.limit },
        429,
      );
    }

    try {
      const bytes = await generateIllustration(buildIllustrationPrompt(subject));
      const uploadedUrl = await storeIllustration(admin, recipeId, bytes);
      let illustrationUrl = uploadedUrl;

      if (privateFavorite && favorite && snapshot) {
        const { error } = await admin
          .from('favorites')
          .update({ recipe_snapshot: { ...snapshot, illustration_url: uploadedUrl } })
          .eq('id', favorite.id);
        if (error) throw new Error('illustration_failed');
      } else {
        illustrationUrl = await saveOnRecipe(admin, recipeId, subject.title, uploadedUrl);
      }

      await finishIllustration(admin, begun.id, 'succeeded');
      return jsonResponse({ illustration_url: illustrationUrl });
    } catch (generationError) {
      try {
        await finishIllustration(admin, begun.id, 'failed');
      } catch {
        // The pending row still counts. A shared claim expires after 3 minutes.
      }
      if (isTimeoutError(generationError)) return jsonResponse({ error: 'timeout' }, 504);
      return jsonResponse({ error: 'illustration_failed' }, 502);
    }
  } catch (error) {
    if (error instanceof Response) return error;
    if (isTimeoutError(error)) return jsonResponse({ error: 'timeout' }, 504);
    return jsonResponse({ error: 'illustration_failed' }, 502);
  }
});
