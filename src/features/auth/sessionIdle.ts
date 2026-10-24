import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, type AppStateStatus } from 'react-native';

import { formatSupabaseNetworkError, getSupabase, getSupabaseAuthStorageKey } from '@/shared/api/supabase';

const LAST_ACTIVE_KEY = 'session-last-active-at';

/** Sign out locally if the app has not been opened/used for this long. */
export const SESSION_IDLE_MS = 8 * 60 * 60 * 1000;

type SignOutErrorLike = {
  name?: string;
  status?: number;
};

export type LocalSignOutOutcome = 'signed-out' | 'offline' | 'unchanged';

type AuthClient = ReturnType<typeof getSupabase>;

export async function readLastActiveAt(): Promise<number | null> {
  const raw = await AsyncStorage.getItem(LAST_ACTIVE_KEY);
  if (!raw) return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

export async function touchLastActiveAt(): Promise<void> {
  await AsyncStorage.setItem(LAST_ACTIVE_KEY, String(Date.now()));
}

export async function clearLastActiveAt(): Promise<void> {
  await AsyncStorage.removeItem(LAST_ACTIVE_KEY);
}

function authStorageKeys(): string[] {
  const storageKey = getSupabaseAuthStorageKey();
  return [storageKey, `${storageKey}-code-verifier`, `${storageKey}-user`];
}

/**
 * auth-js 2.105.4 returns { error } for a failed logout and keeps the session,
 * except 401, 403, 404, and a missing session, which it already clears.
 */
function isAlreadySignedOutError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const record = error as SignOutErrorLike;
  if (record.name === 'AuthSessionMissingError') return true;
  return record.status === 401 || record.status === 403 || record.status === 404;
}

async function localAuthSessionGone(sb: AuthClient): Promise<boolean> {
  const stored = await AsyncStorage.getItem(getSupabaseAuthStorageKey());
  if (stored != null) return false;
  try {
    const { data } = await sb.auth.getSession();
    return data.session == null;
  } catch (error: unknown) {
    console.warn('[auth] getSession after sign-out failed', formatSupabaseNetworkError(error));
    return false;
  }
}

async function forceClearLocalAuthSession(sb: AuthClient): Promise<boolean> {
  try {
    await sb.auth.stopAutoRefresh();
  } catch (error: unknown) {
    console.warn('[auth] stopAutoRefresh failed', formatSupabaseNetworkError(error));
  }
  await AsyncStorage.multiRemove(authStorageKeys());
  return localAuthSessionGone(sb);
}

/**
 * Signs out on the server when it can be reached. A network failure still
 * removes the device session. `offline` means that fallback ran and the
 * local session is gone.
 */
export async function signOutLocalSession(): Promise<LocalSignOutOutcome> {
  const sb = getSupabase();
  let error: unknown = null;
  try {
    const result = await sb.auth.signOut();
    error = result.error;
  } catch (caught) {
    error = caught;
  }

  if (!error) {
    return (await localAuthSessionGone(sb)) ? 'signed-out' : 'unchanged';
  }

  const cleared = await forceClearLocalAuthSession(sb);
  if (!cleared) return 'unchanged';
  return isAlreadySignedOutError(error) ? 'signed-out' : 'offline';
}

/** Returns true only after the local session is gone because of idle timeout. */
export async function signOutIfIdle(): Promise<boolean> {
  const last = await readLastActiveAt();
  if (last == null) return false;
  if (Date.now() - last <= SESSION_IDLE_MS) return false;

  const outcome = await signOutLocalSession();
  if (outcome === 'unchanged') return false;
  await clearLastActiveAt();
  return true;
}

let appStateListenerStarted = false;
let onIdleSignedOut: (() => void) | null = null;

/**
 * One process-wide AppState listener: on foreground, sign out if idle,
 * otherwise refresh lastActiveAt. Do not touch lastActiveAt on token refresh.
 */
export function startSessionIdleAppStateListener(onSignedOut?: (() => void) | null): void {
  if (onSignedOut !== undefined) onIdleSignedOut = onSignedOut;
  if (appStateListenerStarted) return;
  appStateListenerStarted = true;

  const onChange = (next: AppStateStatus) => {
    if (next !== 'active') return;
    void signOutIfIdle().then((signedOut) => {
      if (signedOut) onIdleSignedOut?.();
      else void touchLastActiveAt();
    });
  };

  AppState.addEventListener('change', onChange);
}
