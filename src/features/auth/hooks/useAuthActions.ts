import { makeRedirectUri } from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
import { useCallback } from 'react';

import { env } from '@/shared/api/env';
import { getSupabase } from '@/shared/api/supabase';

WebBrowser.maybeCompleteAuthSession();

function getRedirectUri(): string {
  return makeRedirectUri({ scheme: env.appScheme, path: 'auth/callback' });
}

async function createSessionFromUrl(url: string): Promise<void> {
  const parsed = new URL(url);
  const hashParams = new URLSearchParams(parsed.hash.replace(/^#/, ''));
  const queryParams = parsed.searchParams;

  const accessToken = hashParams.get('access_token') ?? queryParams.get('access_token');
  const refreshToken = hashParams.get('refresh_token') ?? queryParams.get('refresh_token');

  if (!accessToken) return;

  const sb = getSupabase();
  const { error } = await sb.auth.setSession({
    access_token: accessToken,
    refresh_token: refreshToken ?? '',
  });
  if (error) throw error;
}

async function signInWithOAuthProvider(provider: 'google' | 'apple'): Promise<void> {
  const redirectTo = getRedirectUri();
  const sb = getSupabase();

  const { data, error } = await sb.auth.signInWithOAuth({
    provider,
    options: { redirectTo, skipBrowserRedirect: true },
  });
  if (error) throw error;
  if (!data.url) throw new Error('OAuth URL missing');

  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type === 'success' && result.url) {
    await createSessionFromUrl(result.url);
  }
}

export function useAuthActions() {
  const signInWithGoogle = useCallback(async () => {
    await signInWithOAuthProvider('google');
  }, []);

  const signInWithApple = useCallback(async () => {
    await signInWithOAuthProvider('apple');
  }, []);

  const signInWithEmailOtp = useCallback(async (email: string) => {
    const sb = getSupabase();
    const { error } = await sb.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: getRedirectUri() },
    });
    if (error) throw error;
  }, []);

  const verifyOtp = useCallback(async (email: string, token: string) => {
    const sb = getSupabase();
    const { error } = await sb.auth.verifyOtp({
      email: email.trim(),
      token: token.trim(),
      type: 'email',
    });
    if (error) throw error;
  }, []);

  return { signInWithGoogle, signInWithApple, signInWithEmailOtp, verifyOtp };
}

export { createSessionFromUrl, getRedirectUri };
