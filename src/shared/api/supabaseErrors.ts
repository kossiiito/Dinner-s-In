import { env } from './env';

const SUPABASE_URL_RE = /^https:\/\/([a-z0-9-]+)\.supabase\.co\/?$/i;

export function isSupabaseConfigured(): boolean {
  return Boolean(env.supabaseUrl && env.supabaseAnonKey);
}

export function isValidSupabaseUrl(url: string): boolean {
  if (!url) return false;
  if (url.includes('localhost') || url.includes('127.0.0.1')) return true;
  return SUPABASE_URL_RE.test(url.trim());
}

/** Human-readable config problem, or null if keys look present and URL shape is OK. */
export function getSupabaseConfigError(): string | null {
  if (!env.supabaseUrl || !env.supabaseAnonKey) {
    return (
      'Supabase is not configured. Set EXPO_PUBLIC_SUPABASE_URL and ' +
      'EXPO_PUBLIC_SUPABASE_ANON_KEY in .env, then restart Expo (npx expo start -c).'
    );
  }
  if (!isValidSupabaseUrl(env.supabaseUrl)) {
    return (
      'EXPO_PUBLIC_SUPABASE_URL looks invalid. Expected https://<project-ref>.supabase.co'
    );
  }
  return null;
}

/** Map opaque RN fetch failures to actionable Supabase guidance. */
export function formatSupabaseNetworkError(error: unknown): string {
  const configError = getSupabaseConfigError();
  if (configError) return configError;

  const msg = error instanceof Error ? error.message : String(error);
  if (/network request failed/i.test(msg) || /failed to fetch/i.test(msg)) {
    return (
      'Cannot reach Supabase (Network request failed). Check that EXPO_PUBLIC_SUPABASE_URL ' +
      'is correct, the project is not paused/deleted in the Supabase dashboard, and the device has internet.'
    );
  }
  return msg;
}
