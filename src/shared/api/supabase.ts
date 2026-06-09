import { createClient, SupabaseClient } from '@supabase/supabase-js';

import { env } from './env';

/**
 * Browser/RN client with anon key + RLS. Replace placeholder URL/key for real sync.
 */
let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient {
  if (!client) {
    client = createClient(env.supabaseUrl || 'https://placeholder.local', env.supabaseAnonKey || 'placeholder', {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    });
  }
  return client;
}
