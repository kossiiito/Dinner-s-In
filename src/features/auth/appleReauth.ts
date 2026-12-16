import * as WebBrowser from 'expo-web-browser';

import { getRedirectUri, runIsolatedSignIn } from '@/features/auth/hooks/useAuthActions';
import { classifyAuthCallback } from '@/features/auth/pendingAuthFlow';
import { createIsolatedSupabase } from '@/shared/api/supabase';

export type AppleReauthResult =
  | { status: 'token'; token: string }
  | { status: 'other_account' }
  | { status: 'unavailable' };

const UNAVAILABLE: AppleReauthResult = { status: 'unavailable' };

async function signInForToken(userId: string): Promise<AppleReauthResult> {
  // Never the main client: picking another Apple Account would replace the session, and
  // delete-account would then delete that account instead.
  const client = createIsolatedSupabase();
  const redirectTo = getRedirectUri();

  const { data, error } = await client.auth.signInWithOAuth({
    provider: 'apple',
    options: { redirectTo, skipBrowserRedirect: true },
  });
  if (error || !data.url) return UNAVAILABLE;

  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type !== 'success') return UNAVAILABLE;

  const now = Date.now();
  const callback = classifyAuthCallback(result.url, { kind: 'oauth', redirectTo, startedAt: now }, now);
  if (callback.action !== 'exchange') return UNAVAILABLE;

  const { data: exchanged } = await client.auth.exchangeCodeForSession(callback.code);
  const session = exchanged.session;
  if (!session) return UNAVAILABLE;

  // Local scope ends this temporary session only; the default would end every session.
  void client.auth.signOut({ scope: 'local' }).catch(() => undefined);

  if (session.user.id !== userId) return { status: 'other_account' };
  const token = session.provider_refresh_token;
  return token ? { status: 'token', token } : UNAVAILABLE;
}

/** Signs in with Apple once more, only to obtain a refresh token that can be revoked. */
export function requestAppleRevokeToken(userId: string): Promise<AppleReauthResult> {
  // A cancel and a failure lead to the same choice, so the cause is not kept.
  return runIsolatedSignIn(() => signInForToken(userId)).catch(() => UNAVAILABLE);
}
