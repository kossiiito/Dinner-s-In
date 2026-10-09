import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

import { env } from './env';
import { getSupabaseConfigError, isSupabaseConfigured } from './supabaseErrors';

let client: SupabaseClient | null = null;
let warnedConfig = false;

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

    client = createClient(
      env.supabaseUrl || 'https://supabase-not-configured.invalid',
      env.supabaseAnonKey || 'anon-key-not-configured',
      {
        auth: {
          storage: AsyncStorage,
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false,
          // iOS auth sessions do not return the implicit-flow URL fragment.
          flowType: 'pkce',
        },
      },
    );
  }
  return client;
}

export {
  formatSupabaseNetworkError,
  getSupabaseConfigError,
  isSupabaseConfigured,
  isValidSupabaseUrl,
  readEdgeFunctionErrorMessage,
} from './supabaseErrors';
