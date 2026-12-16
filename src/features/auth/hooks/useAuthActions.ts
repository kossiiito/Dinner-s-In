import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { useCallback } from 'react';

import {
  clearPendingAuthFlow,
  classifyAuthCallback,
  readPendingAuthFlow,
  savePendingAuthFlow,
  type PendingAuthFlow,
} from '@/features/auth/pendingAuthFlow';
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
let callbackQueue: Promise<void> = Promise.resolve();

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const result = callbackQueue.then(task);
  callbackQueue = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

function rememberPendingAuthFlow(flow: PendingAuthFlow): Promise<void> {
  return enqueue(() => savePendingAuthFlow(flow));
}

function abandonPendingAuthFlow(): Promise<void> {
  return enqueue(() => clearPendingAuthFlow());
}

function mapAuthError(error: unknown): string {
  const msg = formatSupabaseNetworkError(error);
  const lower = msg.toLowerCase();
  if (lower.includes('invalid login credentials')) return bg.auth.invalidCredentials;
  if (lower.includes('email not confirmed')) return bg.auth.emailNotConfirmed;
  if (lower.includes('user already registered')) return bg.auth.emailAlreadyRegistered;
  return msg;
}

export function getRedirectUri(): string {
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

async function applyAuthCallback(url: string): Promise<void> {
  const pending = await readPendingAuthFlow();
  const decision = classifyAuthCallback(url, pending, Date.now());
  if (decision.action === 'ignore') {
    if (decision.clearPending) await clearPendingAuthFlow();
    return;
  }
  if (decision.action === 'reject') {
    await clearPendingAuthFlow();
    throw new Error(decision.message);
  }

  // Consume before the exchange so Linking and the auth browser cannot both redeem this code.
  await clearPendingAuthFlow();
  const { error } = await getSupabase().auth.exchangeCodeForSession(decision.code);
  if (error) throw error;
  // updatePassword refuses to run unless this recovery exchange set the flag.
  passwordRecoveryPending = decision.kind === 'recovery';
}

let isolatedSignInActive = false;

/**
 * Runs a sign-in on a separate client. It shares the callback address, so the app's
 * deep-link listener must not redeem that link (or a pending recovery) meanwhile.
 */
export async function runIsolatedSignIn<T>(task: () => Promise<T>): Promise<T> {
  isolatedSignInActive = true;
  try {
    return await task();
  } finally {
    isolatedSignInActive = false;
  }
}

export function createSessionFromUrl(url: string): Promise<void> {
  // Checked at call time: the listener runs before the browser call resumes.
  if (isolatedSignInActive) return Promise.resolve();
  return enqueue(() => applyAuthCallback(url));
}

async function signInWithOAuthProvider(provider: 'google' | 'apple' | 'facebook'): Promise<void> {
  const configError = getSupabaseConfigError();
  if (configError) throw new Error(configError);

  const redirectTo = getRedirectUri();
  await rememberPendingAuthFlow({ kind: 'oauth', redirectTo, startedAt: Date.now() });

  try {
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
      return;
    }
    await abandonPendingAuthFlow();
  } catch (error) {
    await abandonPendingAuthFlow();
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

    const redirectTo = getRedirectUri();
    await rememberPendingAuthFlow({ kind: 'recovery', redirectTo, startedAt: Date.now() });

    try {
      const sb = getSupabase();
      const { error } = await sb.auth.resetPasswordForEmail(email.trim(), { redirectTo });
      if (error) throw error;
    } catch (error) {
      await abandonPendingAuthFlow();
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
        // No pending flow: opening the confirmation link must not create a session.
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
    if (!passwordRecoveryPending) {
      throw new Error(bg.auth.passwordRecoveryRequired);
    }
    const configError = getSupabaseConfigError();
    if (configError) throw new Error(configError);

    try {
      const sb = getSupabase();
      const { error } = await sb.auth.updateUser({ password });
      if (error) throw error;
      passwordRecoveryPending = false;
    } catch (error) {
      throw new Error(mapAuthError(error));
    }
  }, []);

  return {
    signInWithGoogle,
    signInWithApple,
    signInWithFacebook,
    requestPasswordReset,
    signInWithPassword,
    signUpWithPassword,
    updatePassword,
  };
}

export function isPasswordRecoveryPending(): boolean {
  return passwordRecoveryPending;
}

export function clearPasswordRecoveryPending(): void {
  passwordRecoveryPending = false;
}
