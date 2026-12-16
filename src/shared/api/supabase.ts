import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

import { env } from './env';
import { getSupabaseConfigError, isSupabaseConfigured } from './supabaseErrors';

let client: SupabaseClient | null = null;
let warnedConfig = false;

function configuredSupabaseUrl(): string {
  return env.supabaseUrl || 'https://supabase-not-configured.invalid';
}

/**
 * supabase-js derives this as `sb-<project-ref>-auth-token`. Setting any other
 * value drops every session already stored on device.
 */
export function getSupabaseAuthStorageKey(): string {
  const hostname = new URL(configuredSupabaseUrl()).hostname;
  return `sb-${hostname.split('.')[0]}-auth-token`;
}

/**
 * Browser/RN client with anon key + RLS. Session persisted via AsyncStorage.
 * Uses a non-routable placeholder when env is missing so callers get a clear
 * Network / config error instead of a confusing crash at import time.
 */
export function getSupabase(): SupabaseClient {
  if (!client) {
    if (!warnedConfig) {
      warnedConfig = true;
      const configError = getSupabaseConfigError();
      if (configError) {
        console.warn(`[supabase] ${configError}`);
      } else if (!isSupabaseConfigured()) {
        console.warn(
          '[supabase] Missing EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY. API calls will fail.',
        );
      }
    }

    const supabaseUrl = configuredSupabaseUrl();
    client = createClient(supabaseUrl, env.supabaseAnonKey || 'anon-key-not-configured', {
      auth: {
        storage: AsyncStorage,
        storageKey: getSupabaseAuthStorageKey(),
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
        // iOS auth sessions do not return the implicit-flow URL fragment.
        flowType: 'pkce',
      },
    });
  }
  return client;
}

/**
 * A throwaway client for confirming an identity without touching the signed-in session.
 * It persists nothing, so its PKCE verifier and tokens live in memory only.
 */
export function createIsolatedSupabase(): SupabaseClient {
  return createClient(configuredSupabaseUrl(), env.supabaseAnonKey || 'anon-key-not-configured', {
    auth: {
      storageKey: 'mealbuddy.isolated-auth',
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      flowType: 'pkce',
    },
  });
}

export {
  formatSupabaseNetworkError,
  getSupabaseConfigError,
  isSupabaseConfigured,
  isValidSupabaseUrl,
  readEdgeFunctionErrorMessage,
} from './supabaseErrors';
