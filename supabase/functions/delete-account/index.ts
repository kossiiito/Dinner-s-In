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
 * otherwise leave orphaned rows behind, and (b) the server log
 * records exactly what was removed if the final auth delete ever fails. Failure responses carry
 * a fixed code and a request id only; table names and database messages stay in the log.
 *
 * Dinner-share sessions are handled member-first: the account's own membership
 * and attached profiles are removed from sessions hosted by other users (those
 * sessions keep working for everyone else), and only sessions this user hosts
 * are deleted outright — that cascade touches join rows of that one session,
 * never another account's member_profiles or preferences.
 *
 * recipe_pool.creator_id is ON DELETE SET NULL, so the creator's private rows
 * (any status) and drafts are deleted first with their dependents; public rows
 * stay and are anonymized by that SET NULL. Favorite illustrations only this
 * account references are removed from the public bucket; a storage failure is
 * reported in storage_failed and does not stop the deletion.
 *
 * `recipes` is a global deterministic cache keyed by cache_key and holds no
 * personal data, so it is intentionally left untouched.
 */
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'jsr:@supabase/supabase-js@2';

import { newRequestId } from '../_shared/errorResponse.ts';
import { authDeleteFailedResponse, deleteAccountUnexpectedResponse } from './errorResponses.ts';
import { purgeAccountData } from './purgeAccount.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  const requestId = newRequestId();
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

    const { deleted, storage_failed } = await purgeAccountData(admin, userId, requestId);

    const { error: authDeleteError } = await admin.auth.admin.deleteUser(userId);
    if (authDeleteError) {
      return authDeleteFailedResponse(authDeleteError, requestId, storage_failed, deleted, corsHeaders);
    }

    return jsonResponse({ success: true, user_id: userId, deleted, storage_failed });
  } catch (err) {
    if (err instanceof Response) return err;
    return deleteAccountUnexpectedResponse(err, requestId, corsHeaders);
  }
});
