import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, type AppStateStatus } from 'react-native';

import { formatSupabaseNetworkError, getSupabase } from '@/shared/api/supabase';

const LAST_ACTIVE_KEY = 'session-last-active-at';

/** Sign out locally if the app has not been opened/used for this long. */
export const SESSION_IDLE_MS = 8 * 60 * 60 * 1000;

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

/** Returns true when the local session was cleared because of idle timeout. */
export async function signOutIfIdle(): Promise<boolean> {
  const last = await readLastActiveAt();
  if (last == null) return false;
  if (Date.now() - last <= SESSION_IDLE_MS) return false;

  const sb = getSupabase();
  try {
    await sb.auth.signOut();
  } catch (error: unknown) {
    console.warn('[auth] idle signOut failed', formatSupabaseNetworkError(error));
  }
  await clearLastActiveAt();
  return true;
}

let appStateListenerStarted = false;

/**
 * One process-wide AppState listener: on foreground, sign out if idle,
 * otherwise refresh lastActiveAt. Do not touch lastActiveAt on token refresh.
 */
export function startSessionIdleAppStateListener(): void {
  if (appStateListenerStarted) return;
  appStateListenerStarted = true;

  const onChange = (next: AppStateStatus) => {
    if (next !== 'active') return;
    void signOutIfIdle().then((signedOut) => {
      if (!signedOut) void touchLastActiveAt();
    });
  };

  AppState.addEventListener('change', onChange);
}
