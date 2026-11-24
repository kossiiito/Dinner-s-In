import { publicErrorResponse, type KnownErrors } from '../_shared/errorResponse.ts';

/**
 * Codes that handleJoin may answer or the function may throw on purpose.
 * Quota and rate-limit answers are built elsewhere and keep their own bodies.
 */
export const JOIN_REFUSAL_STATUS = {
  invalid_invite_code: 400,
  cannot_join_own_share: 400,
  invite_not_found: 404,
  share_full: 409,
  share_ended: 410,
  invite_expired: 410,
} as const satisfies KnownErrors;

const DINNER_SHARE_ERROR_STATUS = {
  server_config_missing: 500,
  invite_code_generation_failed: 500,
} as const satisfies KnownErrors;

export function dinnerShareErrorResponse(
  error: unknown,
  requestId: string,
  action: string,
  headers: Record<string, string>,
): Response {
  return publicErrorResponse(error, DINNER_SHARE_ERROR_STATUS, requestId, 'dinner-share', action, headers);
}
