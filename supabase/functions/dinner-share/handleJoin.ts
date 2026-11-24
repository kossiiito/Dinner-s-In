import { createClient } from 'jsr:@supabase/supabase-js@2';

import { dinnerShareQuotaArgs, dinnerShareQuotaResponse, type PlanTier } from './dinnerShareQuota.ts';
import { resolvePublicError } from '../_shared/errorResponse.ts';
import { JOIN_REFUSAL_STATUS } from './errorCodes.ts';
import { inviteCodeForViewer } from './summaryAccess.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

export type { PlanTier };
export type Admin = ReturnType<typeof createClient>;

// 6 digits: legacy codes, valid until they expire (at most 24h after release).
const INVITE_CODE_FORMAT = /^(?:[A-HJ-NP-Z2-9]{8}|[0-9]{6})$/;

type JoinSummary = {
  share: { invite_code: string };
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

/**
 * Every join, hit or miss, records an attempt in its own committed transaction
 * before join_dinner_share_atomic. A refused code raises inside that function
 * and would erase an attempt written in the same transaction.
 */
export async function handleJoin<T extends JoinSummary>(
  admin: Admin,
  userId: string,
  tier: PlanTier,
  rawCode: string,
  loadSummary: (admin: Admin, shareId: string) => Promise<T>,
): Promise<Response> {
  const inviteCode = rawCode.trim().toUpperCase();
  if (!inviteCode) return jsonResponse({ error: 'invite_code_required' }, 400);
  // A malformed code cannot match a share, so it does not spend an attempt.
  if (!INVITE_CODE_FORMAT.test(inviteCode)) return jsonResponse({ error: 'invalid_invite_code' }, 400);

  // The untyped service client types rpc args as undefined.
  const { data: allowed, error: attemptError } = await admin.rpc('record_dinner_share_join_attempt', {
    p_user_id: userId,
  } as never);
  if (attemptError) throw attemptError;
  if (allowed === false) return jsonResponse({ error: 'join_rate_limited' }, 429);
  if (allowed !== true) throw new Error('join_attempt_check_failed');

  const { data: shareId, error } = await admin.rpc('join_dinner_share_atomic', {
    p_guest_user_id: userId,
    p_invite_code: inviteCode,
    ...dinnerShareQuotaArgs(tier),
  } as never);
  if (error || !shareId) {
    const quota = dinnerShareQuotaResponse(error, tier);
    if (quota) throw quota;
    // An unknown RPC failure is thrown so the caller logs it and answers internal_error.
    if (!error) return jsonResponse({ error: 'invite_not_found' }, JOIN_REFUSAL_STATUS.invite_not_found);
    const refusal = resolvePublicError(error, JOIN_REFUSAL_STATUS);
    if (!refusal.known) throw error;
    return jsonResponse({ error: refusal.code }, refusal.status);
  }
  const summary = await loadSummary(admin, shareId as string);
  summary.share.invite_code = inviteCodeForViewer(false, summary.share.invite_code);
  return jsonResponse(summary);
}
