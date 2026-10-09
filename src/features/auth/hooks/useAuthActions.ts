import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { useCallback } from 'react';

import { useGettingStartedStore } from '@/features/home/state/gettingStartedStore';
import { env } from '@/shared/api/env';
import {
  formatSupabaseNetworkError,
  getSupabase,
  getSupabaseConfigError,
} from '@/shared/api/supabase';
import { bg } from '@/shared/i18n/strings';

WebBrowser.maybeCompleteAuthSession();

export const MIN_PASSWORD_LENGTH = 8;
let passwordRecoveryPending = false;

function mapAuthError(error: unknown): string {
  const msg = formatSupabaseNetworkError(error);
  const lower = msg.toLowerCase();
  if (lower.includes('invalid login credentials')) return bg.auth.invalidCredentials;
  if (lower.includes('email not confirmed')) return bg.auth.emailNotConfirmed;
  if (lower.includes('user already registered')) return bg.auth.emailAlreadyRegistered;
  return msg;
}

function getRedirectUri(): string {
  // createURL uses the configured custom scheme in dev/release builds and
  // Expo's own exp:// URL when running in Expo Go.
  const redirectTo = Linking.createURL('auth/callback', { scheme: env.appScheme });
  try {
    const url = new URL(redirectTo);
    const isIpv4 = /^\d{1,3}(\.\d{1,3}){3}$/.test(url.hostname);
    if (isIpv4 && url.hostname !== '127.0.0.1') {
      // Supabase rejects non-loopback IP redirect hosts before checking the
      // allow list, then falls back to the Site URL.
      url.hostname = '127.0.0.1';
      return url.toString();
    }
  } catch {
    // Keep the URL produced by Linking.createURL.
  }
  return redirectTo;
}

async function createSessionFromUrl(url: string): Promise<void> {
  const parsed = new URL(url);
  const hashParams = new URLSearchParams(parsed.hash.replace(/^#/, ''));
  const queryParams = parsed.searchParams;
  const callbackError = hashParams.get('error_description') ?? queryParams.get('error_description');
  if (callbackError) throw new Error(decodeURIComponent(callbackError.replace(/\+/g, ' ')));

  const accessToken = hashParams.get('access_token') ?? queryParams.get('access_token');
  const refreshToken = hashParams.get('refresh_token') ?? queryParams.get('refresh_token');
  const code = queryParams.get('code');

  const sb = getSupabase();
  if (!accessToken && code) {
    const { error } = await sb.auth.exchangeCodeForSession(code);
    if (error) throw error;
    return;
  }
  if (!accessToken) return;
  const recoveryType =
    hashParams.get('type') ?? queryParams.get('type');
  if (recoveryType === 'recovery') passwordRecoveryPending = true;

  const { error } = await sb.auth.setSession({
    access_token: accessToken,
    refresh_token: refreshToken ?? '',
  });
  if (error) throw error;
}

async function signInWithOAuthProvider(provider: 'google' | 'apple' | 'facebook'): Promise<void> {
  const configError = getSupabaseConfigError();
  if (configError) throw new Error(configError);

  try {
    const redirectTo = getRedirectUri();
    const sb = getSupabase();

    const { data, error } = await sb.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo,
        skipBrowserRedirect: true,
        ...(provider === 'google' ? { queryParams: { prompt: 'select_account' } } : {}),
      },
    });
    if (error) throw error;
    if (!data.url) throw new Error('OAuth URL missing');

    const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
    if (result.type === 'success' && result.url) {
      await createSessionFromUrl(result.url);
    } else {
      // cancel/dismiss/opened/locked are non-auth terminal states here.
      // Transport/provider failures are thrown by signInWithOAuth or the
      // browser call and are handled by the catch below.
      return;
    }
  } catch (error) {
    throw new Error(formatSupabaseNetworkError(error));
  }
}

export function useAuthActions() {
  const signInWithGoogle = useCallback(async () => {
    await signInWithOAuthProvider('google');
  }, []);

  const signInWithApple = useCallback(async () => {
    await signInWithOAuthProvider('apple');
  }, []);

  const signInWithFacebook = useCallback(async () => {
    await signInWithOAuthProvider('facebook');
  }, []);

  const requestPasswordReset = useCallback(async (email: string) => {
    const configError = getSupabaseConfigError();
    if (configError) throw new Error(configError);

    try {
      const sb = getSupabase();
      const { error } = await sb.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: getRedirectUri(),
      });
      if (error) throw error;
    } catch (error) {
      throw new Error(formatSupabaseNetworkError(error));
    }
  }, []);

  const signInWithEmailOtp = useCallback(async (email: string) => {
    const configError = getSupabaseConfigError();
    if (configError) throw new Error(configError);

    try {
      const sb = getSupabase();
      const { error } = await sb.auth.signInWithOtp({
        email: email.trim(),
        options: { emailRedirectTo: getRedirectUri() },
      });
      if (error) throw error;
    } catch (error) {
      throw new Error(formatSupabaseNetworkError(error));
    }
  }, []);

  const verifyOtp = useCallback(async (email: string, token: string) => {
    const configError = getSupabaseConfigError();
    if (configError) throw new Error(configError);

    try {
      const sb = getSupabase();
      const { error } = await sb.auth.verifyOtp({
        email: email.trim(),
        token: token.trim(),
        type: 'email',
      });
      if (error) throw error;
    } catch (error) {
      throw new Error(formatSupabaseNetworkError(error));
    }
  }, []);

  const signInWithPassword = useCallback(async (email: string, password: string) => {
    const configError = getSupabaseConfigError();
    if (configError) throw new Error(configError);

    try {
      const sb = getSupabase();
      const { error } = await sb.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) throw error;
    } catch (error) {
      throw new Error(mapAuthError(error));
    }
  }, []);

  const signUpWithPassword = useCallback(async (email: string, password: string): Promise<'session' | 'confirm'> => {
    const configError = getSupabaseConfigError();
    if (configError) throw new Error(configError);

    try {
      const sb = getSupabase();
      const { data, error } = await sb.auth.signUp({
        email: email.trim(),
        password,
        options: { emailRedirectTo: getRedirectUri() },
      });
      if (error) throw error;
      if (data.user && (data.session || (data.user.identities?.length ?? 0) > 0)) {
        useGettingStartedStore.getState().activateForUser(data.user.id);
      }
      if (data.session) return 'session';
      return 'confirm';
    } catch (error) {
      throw new Error(mapAuthError(error));
    }
  }, []);

  const updatePassword = useCallback(async (password: string) => {
    const configError = getSupabaseConfigError();
    if (configError) throw new Error(configError);

    try {
      const sb = getSupabase();
      const { error } = await sb.auth.updateUser({ password });
      if (error) throw error;
    } catch (error) {
      throw new Error(mapAuthError(error));
    }
  }, []);

  return {
    signInWithGoogle,
    signInWithApple,
    signInWithFacebook,
    requestPasswordReset,
    signInWithEmailOtp,
    verifyOtp,
    signInWithPassword,
    signUpWithPassword,
    updatePassword,
  };
}

export { createSessionFromUrl, getRedirectUri };
export function isPasswordRecoveryPending(): boolean {
  return passwordRecoveryPending;
}

export function clearPasswordRecoveryPending(): void {
  passwordRecoveryPending = false;
}
