import { authDeleteFailedResponse } from './errorResponses.ts';
import { purgeAccountData, type Admin } from './purgeAccount.ts';

export type RevokeApple = (token: unknown, requestId: string) => Promise<boolean>;

export type DeleteAccountInput = {
  admin: Admin;
  userId: string;
  appleToken: unknown;
  requestId: string;
  headers: Record<string, string>;
  revoke: RevokeApple;
};

/** The only field read from the body. An empty or unreadable body means no token. */
export async function readAppleToken(req: Request): Promise<unknown> {
  const body: unknown = await req.json().catch(() => null);
  return body && typeof body === 'object' ? (body as Record<string, unknown>).apple_refresh_token : undefined;
}

/**
 * Purge, delete the auth user, then revoke Apple. Revocation comes last so a failed
 * deletion leaves the sign-in intact, and its outcome never changes the deletion's.
 */
export async function deleteAccount(input: DeleteAccountInput): Promise<Response> {
  const { admin, userId, appleToken, requestId, headers, revoke } = input;
  const { deleted, storage_failed } = await purgeAccountData(admin, userId, requestId);

  const { error: authDeleteError } = await admin.auth.admin.deleteUser(userId);
  if (authDeleteError) {
    return authDeleteFailedResponse(authDeleteError, requestId, storage_failed, deleted, headers);
  }

  const apple = appleToken == null ? {} : { apple_revoked: await revoke(appleToken, requestId) };
  return new Response(JSON.stringify({ success: true, user_id: userId, deleted, storage_failed, ...apple }), {
    status: 200,
    headers: { ...headers, 'Content-Type': 'application/json' },
  });
}
