import { publicErrorResponse } from '../_shared/errorResponse.ts';

/**
 * Plain Errors that can reach the catch-all with a code the client already maps
 * (ALLERGEN_VIOLATION, pool_serve_failed). Their text and 500 status are unchanged.
 * Everything else, including OpenAI and PostgREST failures, becomes `internal_error`.
 */
const UNEXPECTED_ERROR_STATUS = {
  ALLERGEN_VIOLATION: 500,
  EXCLUDED_TITLE_REPEATED: 500,
  pool_serve_failed: 500,
} as const;

export function unexpectedErrorResponse(
  error: unknown,
  requestId: string,
  headers: Record<string, string>,
): Response {
  return publicErrorResponse(error, UNEXPECTED_ERROR_STATUS, requestId, 'ai-meal-proxy', 'generate', headers);
}
