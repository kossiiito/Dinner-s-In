/**
 * Supabase Edge Function: "Share a dinner" — multi-adult allergy/diet sync.
 *
 * Free tier: 2 create/join actions per calendar month (Europe/Sofia).
 * Premium: unlimited.
 * A client cannot be granted an open SELECT on dinner_shares filtered by
 * invite_code (RLS is row-level, not query-level, so that would leak every
 * other host's active session). This function uses the service role to:
 *   - create   a new session with a unique six-digit invite code (host only)
 *   - join     an existing session by code (validates status + expiry)
 *   - summary  compute the combined allergy/diet/dislike summary for a session
 *
 * "leave" and "end" do not need this function — they are plain row
 * delete/update statements a client can already perform under RLS
 * (delete own dinner_share_members row / update own dinner_shares.status).
 */
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'jsr:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

type PlanTier = 'free' | 'premium';
type Admin = ReturnType<typeof createClient>;

const SHARE_TTL_HOURS = 24;
const FREE_DINNER_SHARE_MONTHLY = 2;

type MemberProfileRow = {
  id: string;
  display_name: string;
  kind: string;
  allergies: string[];
  dislikes: string[];
  likes: string[];
  owner_user_id: string;
};

type MergedSummary = {
  allergens: string[];
  diet_tags: string[];
  dislikes: string[];
  likes: string[];
};

type MemberSummary = {
  user_id: string;
  email: string | null;
  diet_tags: string[];
  allergens: string[];
};

type ShareSummaryResponse = {
  share: {
    id: string;
    status: string;
    invite_code: string;
    host_user_id: string;
    expires_at: string | null;
    created_at: string;
  };
  members: MemberSummary[];
  profiles: Array<Pick<MemberProfileRow, 'id' | 'display_name' | 'kind' | 'allergies' | 'dislikes' | 'likes' | 'owner_user_id'>>;
  merged: MergedSummary;
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

type SupabaseErrorLike = {
  message?: unknown;
  code?: unknown;
  details?: unknown;
  hint?: unknown;
};

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === 'string' && error.trim()) return error;
  if (error && typeof error === 'object') {
    const candidate = error as SupabaseErrorLike;
    if (typeof candidate.message === 'string' && candidate.message.trim()) {
      return candidate.message;
    }
  }
  return 'internal_error';
}

function errorMetadata(error: unknown): Record<string, string> {
  if (!error || typeof error !== 'object') return {};
  const candidate = error as SupabaseErrorLike;
  const metadata: Record<string, string> = {};
  for (const key of ['code', 'details', 'hint'] as const) {
    if (typeof candidate[key] === 'string' && candidate[key].trim()) {
      metadata[key] = candidate[key];
    }
  }
  return metadata;
}

function logError(requestId: string, action: string, error: unknown): void {
  console.error('[dinner-share]', JSON.stringify({
    request_id: requestId,
    action,
    message: errorMessage(error),
    ...errorMetadata(error),
  }));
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
  const raw = parts.find((p) => p.type === 'timeZoneName')?.value ?? 'GMT+2';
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

/** Counts host creates + guest joins this calendar month (Europe/Sofia). */
async function countDinnerShareActions(admin: Admin, userId: string, since: Date): Promise<number> {
  const sinceIso = since.toISOString();

  const { count: created, error: createError } = await admin
    .from('dinner_shares')
    .select('*', { count: 'exact', head: true })
    .eq('host_user_id', userId)
    .gte('created_at', sinceIso);
  if (createError) throw createError;

  const { data: guestRows, error: guestError } = await admin
    .from('dinner_share_members')
    .select('share_id, dinner_shares!inner(host_user_id)')
    .eq('user_id', userId)
    .gte('joined_at', sinceIso);
  if (guestError) throw guestError;

  const guestJoins = (guestRows ?? []).filter((row) => {
    const share = row.dinner_shares as { host_user_id?: string } | null;
    return share?.host_user_id !== userId;
  }).length;

  return (created ?? 0) + guestJoins;
}

async function enforceDinnerShareQuota(admin: Admin, userId: string, tier: PlanTier): Promise<void> {
  if (tier === 'premium') return;

  const monthStart = sofiaMonthStart(new Date());
  const used = await countDinnerShareActions(admin, userId, monthStart);
  if (used >= FREE_DINNER_SHARE_MONTHLY) {
    throw jsonResponse(
      { error: 'dinner_share_quota_exceeded', tier, monthly: used, limit: FREE_DINNER_SHARE_MONTHLY },
      429,
    );
  }
}

async function isShareMember(admin: Admin, shareId: string, userId: string): Promise<boolean> {
  const { data: share } = await admin
    .from('dinner_shares')
    .select('host_user_id')
    .eq('id', shareId)
    .maybeSingle();
  if (share?.host_user_id === userId) return true;

  const { data: member } = await admin
    .from('dinner_share_members')
    .select('user_id')
    .eq('share_id', shareId)
    .eq('user_id', userId)
    .maybeSingle();
  return Boolean(member);
}

async function buildSummary(admin: Admin, shareId: string): Promise<ShareSummaryResponse> {
  const { data: share, error: shareError } = await admin
    .from('dinner_shares')
    .select('id, status, invite_code, host_user_id, expires_at, created_at')
    .eq('id', shareId)
    .single();
  if (shareError || !share) throw new Error('share_not_found');
  if (share.status === 'active' && share.expires_at && new Date(share.expires_at).getTime() <= Date.now()) {
    await admin.from('dinner_shares').update({ status: 'ended' }).eq('id', shareId).eq('status', 'active');
    share.status = 'ended';
  }

  const { data: memberRows, error: membersError } = await admin
    .from('dinner_share_members')
    .select('user_id')
    .eq('share_id', shareId);
  if (membersError) throw membersError;

  const memberIds = Array.from(new Set([share.host_user_id, ...(memberRows ?? []).map((m) => m.user_id)]));

  const { data: prefRows, error: prefError } = await admin
    .from('preferences')
    .select('user_id, diet_tags, allergens')
    .in('user_id', memberIds);
  if (prefError) throw prefError;

  const emailByUserId = new Map<string, string | null>();
  await Promise.all(
    memberIds.map(async (id) => {
      try {
        const { data } = await admin.auth.admin.getUserById(id);
        emailByUserId.set(id, data?.user?.email ?? null);
      } catch {
        emailByUserId.set(id, null);
      }
    }),
  );

  const members: MemberSummary[] = memberIds.map((id) => {
    const pref = (prefRows ?? []).find((p) => p.user_id === id);
    return {
      user_id: id,
      email: emailByUserId.get(id) ?? null,
      diet_tags: pref?.diet_tags ?? [],
      allergens: pref?.allergens ?? [],
    };
  });

  const { data: shareProfileRows, error: shareProfileError } = await admin
    .from('dinner_share_profiles')
    .select('profile_id')
    .eq('share_id', shareId);
  if (shareProfileError) throw shareProfileError;

  const profileIds = (shareProfileRows ?? []).map((r) => r.profile_id);
  let profiles: MemberProfileRow[] = [];
  if (profileIds.length > 0) {
    const { data: profileRows, error: profileError } = await admin
      .from('member_profiles')
      .select('id, display_name, kind, allergies, dislikes, likes, owner_user_id')
      .in('id', profileIds);
    if (profileError) throw profileError;
    profiles = profileRows ?? [];
  }

  const merged: MergedSummary = {
    allergens: Array.from(new Set(members.flatMap((m) => m.allergens))).sort(),
    diet_tags: Array.from(new Set(members.flatMap((m) => m.diet_tags))).sort(),
    dislikes: Array.from(new Set(profiles.flatMap((p) => p.dislikes ?? []))).sort(),
    likes: Array.from(new Set(profiles.flatMap((p) => p.likes ?? []))).sort(),
  };
  // Fold profile allergies (e.g. a child's) into the combined allergen list too.
  merged.allergens = Array.from(
    new Set([...merged.allergens, ...profiles.flatMap((p) => p.allergies ?? [])]),
  ).sort();

  return {
    share: {
      id: share.id,
      status: share.status,
      invite_code: share.invite_code,
      host_user_id: share.host_user_id,
      expires_at: share.expires_at,
      created_at: share.created_at,
    },
    members,
    profiles: profiles.map((p) => ({
      id: p.id,
      display_name: p.display_name,
      kind: p.kind,
      allergies: p.allergies ?? [],
      dislikes: p.dislikes ?? [],
      likes: p.likes ?? [],
      owner_user_id: p.owner_user_id,
    })),
    merged,
  };
}

async function handleCreate(admin: Admin, userId: string): Promise<Response> {
  const expiresAt = new Date(Date.now() + SHARE_TTL_HOURS * 60 * 60 * 1000).toISOString();
  const { data: shareId, error } = await admin.rpc('create_dinner_share_atomic', {
    p_host_user_id: userId,
    p_expires_at: expiresAt,
  });
  if (error || !shareId) throw error ?? new Error('invite_code_generation_failed');
  return jsonResponse(await buildSummary(admin, shareId as string));
}

async function handleJoin(admin: Admin, userId: string, rawCode: string): Promise<Response> {
  const inviteCode = rawCode.trim().toUpperCase();
  if (!inviteCode) return jsonResponse({ error: 'invite_code_required' }, 400);

  const { data: shareId, error } = await admin.rpc('join_dinner_share_atomic', {
    p_guest_user_id: userId,
    p_invite_code: inviteCode,
  });
  if (error || !shareId) {
    const message = error?.message ?? 'invite_not_found';
    const status = message.includes('not_found') ? 404 : message.includes('expired') || message.includes('ended') ? 410 : 400;
    return jsonResponse({ error: message }, status);
  }
  return jsonResponse(await buildSummary(admin, shareId as string));
}

async function handleSummary(admin: Admin, userId: string, shareId: string): Promise<Response> {
  if (!shareId) return jsonResponse({ error: 'share_id_required' }, 400);
  const member = await isShareMember(admin, shareId, userId);
  if (!member) return jsonResponse({ error: 'not_a_member' }, 403);
  const summary = await buildSummary(admin, shareId);
  return jsonResponse(summary);
}

Deno.serve(async (req) => {
  const requestId = crypto.randomUUID();
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'method_not_allowed' }, 405);
  }

  let action = 'unknown';
  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
      const missing = [
        !supabaseUrl ? 'SUPABASE_URL' : null,
        !supabaseAnonKey ? 'SUPABASE_ANON_KEY' : null,
        !serviceRoleKey ? 'SUPABASE_SERVICE_ROLE_KEY' : null,
      ].filter((name): name is string => Boolean(name));
      const configError = new Error(`dinner_share_server_config_missing:${missing.join(',')}`);
      Object.assign(configError, { code: 'server_config_missing' });
      throw configError;
    }

    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return jsonResponse({ error: 'unauthorized' }, 401);

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userError } = await userClient.auth.getUser();
    if (userError || !userData.user) return jsonResponse({ error: 'unauthorized' }, 401);

    const userId = userData.user.id;
    const admin = createClient(supabaseUrl, serviceRoleKey);

    const body = await req.json().catch(() => ({}));
    action = typeof body.action === 'string' ? body.action : '';

    if (action === 'create') {
      const tier = await resolvePlanTier(admin, userId);
      await enforceDinnerShareQuota(admin, userId, tier);
      return await handleCreate(admin, userId);
    }

    if (action === 'join') {
      const tier = await resolvePlanTier(admin, userId);
      await enforceDinnerShareQuota(admin, userId, tier);
      const inviteCode = typeof body.invite_code === 'string' ? body.invite_code : '';
      return await handleJoin(admin, userId, inviteCode);
    }

    if (action === 'summary') {
      const shareId = typeof body.share_id === 'string' ? body.share_id : '';
      return await handleSummary(admin, userId, shareId);
    }

    return jsonResponse({ error: 'unknown_action' }, 400);
  } catch (err) {
    if (err instanceof Response) return err;
    logError(requestId, action, err);
    const metadata = errorMetadata(err);
    return jsonResponse(
      {
        error: errorMessage(err),
        request_id: requestId,
        ...(metadata.code ? { code: metadata.code } : {}),
      },
      500,
    );
  }
});
