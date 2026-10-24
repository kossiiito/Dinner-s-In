/**
 * Supabase Edge Function: permanent account + data deletion.
 *
 * Google Play / App Store requirement: an account created in the app must be
 * deletable from inside the app. The caller is always taken from the verified
 * JWT — never from the request body — so a user can only ever delete themselves.
 *
 * Every public table that stores user rows references public.profiles(id) with
 * ON DELETE CASCADE, and profiles.id references auth.users(id) the same way, so
 * auth.admin.deleteUser() alone would already cascade. The explicit deletes are
 * kept because (a) analytics_events.user_id is ON DELETE SET NULL and would
 * otherwise leave orphaned rows behind, and (b) they make the response report
 * exactly what was removed if the final auth delete ever fails.
 *
 * Dinner-share sessions are handled member-first: the account's own membership
 * and attached profiles are removed from sessions hosted by other users (those
 * sessions keep working for everyone else), and only sessions this user hosts
 * are deleted outright — that cascade touches join rows of that one session,
 * never another account's member_profiles or preferences.
 *
 * `recipes` is a global deterministic cache keyed by cache_key and holds no
 * personal data, so it is intentionally left untouched.
 */
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'jsr:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

type Admin = ReturnType<typeof createClient>;
type DeletedCounts = Record<string, number>;

/** Tables owned 1:1 by the account, deleted by a plain user-id match. */
const OWNED_TABLES: Array<{ table: string; column: string }> = [
  { table: 'nutrition_logs', column: 'user_id' },
  { table: 'nutrition_profiles', column: 'user_id' },
  { table: 'receipt_scans', column: 'user_id' },
  { table: 'recipe_illustration_usage', column: 'user_id' },
  { table: 'favorites', column: 'user_id' },
  { table: 'shopping_items', column: 'user_id' },
  { table: 'pantry_items', column: 'user_id' },
  { table: 'weekly_plans', column: 'user_id' },
  { table: 'meal_generations', column: 'user_id' },
  { table: 'subscriptions', column: 'user_id' },
  { table: 'analytics_events', column: 'user_id' },
  { table: 'member_profiles', column: 'owner_user_id' },
  { table: 'preferences', column: 'user_id' },
];

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

async function deleteWhere(
  admin: Admin,
  table: string,
  column: string,
  userId: string,
  counts: DeletedCounts,
): Promise<void> {
  const { count, error } = await admin
    .from(table)
    .delete({ count: 'exact' })
    .eq(column, userId);

  if (error) {
    throw jsonResponse({ error: 'delete_failed', table, detail: error.message, deleted: counts }, 500);
  }
  counts[table] = (counts[table] ?? 0) + (count ?? 0);
}

/**
 * Detach the account from dinner-share sessions before its rows are removed.
 * Order matters: profile attachments -> own membership -> sessions it hosts.
 */
async function unwindDinnerShares(admin: Admin, userId: string, counts: DeletedCounts): Promise<void> {
  await deleteWhere(admin, 'dinner_share_profiles', 'added_by', userId, counts);
  await deleteWhere(admin, 'dinner_share_members', 'user_id', userId, counts);
  await deleteWhere(admin, 'dinner_shares', 'host_user_id', userId, counts);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'method_not_allowed' }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return jsonResponse({ error: 'unauthorized' }, 401);

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userError } = await userClient.auth.getUser();
    if (userError || !userData.user) return jsonResponse({ error: 'unauthorized' }, 401);

    // Identity comes from the verified JWT only; any user_id in the body is ignored.
    const userId = userData.user.id;
    const admin = createClient(supabaseUrl, serviceRoleKey);

    const counts: DeletedCounts = {};

    await unwindDinnerShares(admin, userId, counts);
    for (const { table, column } of OWNED_TABLES) {
      await deleteWhere(admin, table, column, userId, counts);
    }
    await deleteWhere(admin, 'profiles', 'id', userId, counts);

    const { error: authDeleteError } = await admin.auth.admin.deleteUser(userId);
    if (authDeleteError) {
      return jsonResponse(
        { error: 'auth_delete_failed', detail: authDeleteError.message, deleted: counts },
        500,
      );
    }

    return jsonResponse({ success: true, user_id: userId, deleted: counts });
  } catch (err) {
    if (err instanceof Response) return err;
    const message = err instanceof Error ? err.message : 'internal_error';
    return jsonResponse({ error: message }, 500);
  }
});
