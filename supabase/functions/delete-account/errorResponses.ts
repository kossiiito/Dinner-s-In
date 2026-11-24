import { describeError, publicErrorResponse } from '../_shared/errorResponse.ts';

/**
 * The failure bodies carry a fixed code and the request id. Table names, database
 * messages and per-table counts stay in the server log.
 */
export function authDeleteFailedResponse(
  authError: unknown,
  requestId: string,
  storageFailed: number,
  deleted: Record<string, number>,
  headers: Record<string, string>,
): Response {
  console.error(
    '[delete-account]',
    JSON.stringify({
      request_id: requestId,
      action: 'auth_delete',
      ...describeError(authError),
      deleted,
      storage_failed: storageFailed,
    }),
  );
  return new Response(
    JSON.stringify({ error: 'auth_delete_failed', request_id: requestId, storage_failed: storageFailed }),
    { status: 500, headers: { ...headers, 'Content-Type': 'application/json' } },
  );
}

export function deleteAccountUnexpectedResponse(
  error: unknown,
  requestId: string,
  headers: Record<string, string>,
): Response {
  return publicErrorResponse(error, {}, requestId, 'delete-account', 'delete', headers);
}
