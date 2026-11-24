import { isTimeoutError, publicErrorResponse } from '../_shared/errorResponse.ts';

/**
 * Documented error codes of receipt-scan's catch-all (quota and validation answers are
 * returned directly and keep their own codes). Anything else is `internal_error`.
 */
export const RECEIPT_ERROR_STATUS = {
  ai_unavailable: 502,
  scan_failed: 502,
  timeout: 504,
} as const;

/**
 * An OpenAI HTTP failure. The upstream status rides along for the server log only; the
 * response body is never read because it can echo the key's prefix or the receipt.
 */
export function openAiFailure(status: number): Error {
  return Object.assign(new Error('ai_unavailable'), { status });
}

export function receiptErrorResponse(
  error: unknown,
  requestId: string,
  headers: Record<string, string>,
): Response {
  const normalized = isTimeoutError(error) ? new Error('timeout', { cause: error }) : error;
  return publicErrorResponse(normalized, RECEIPT_ERROR_STATUS, requestId, 'receipt-scan', 'scan', headers);
}
