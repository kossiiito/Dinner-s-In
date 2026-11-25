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

type EdgeResponseLike = {
  json: () => Promise<unknown>;
  text?: () => Promise<string>;
  clone?: () => EdgeResponseLike;
};

function isEdgeResponseLike(value: unknown): value is EdgeResponseLike {
  return Boolean(value && typeof value === 'object' && typeof (value as EdgeResponseLike).json === 'function');
}

function messageFromEdgeBody(body: unknown): string | null {
  if (typeof body === 'string' && body.trim()) return body.trim();
  if (!body || typeof body !== 'object') return null;
  const record = body as { error?: unknown; message?: unknown };
  if (typeof record.error === 'string' && record.error.trim()) return record.error;
  if (typeof record.message === 'string' && record.message.trim()) return record.message;
  return null;
}

/**
 * Reads an Edge Function error body.
 * React Native's fetch Response often fails `instanceof Response`, and `clone()`
 * throws on some devices, which otherwise hides quota and validation codes.
 */
async function readEdgeResponseBody(response: EdgeResponseLike): Promise<unknown> {
  const sources: EdgeResponseLike[] = [];
  if (typeof response.clone === 'function') {
    try {
      sources.push(response.clone());
    } catch {
      // clone() is missing or broken on some React Native fetch implementations.
    }
  }
  sources.push(response);

  for (const source of sources) {
    try {
      return await source.json();
    } catch {
      // Body was not JSON, or this copy was already consumed.
    }
    if (typeof source.text !== 'function') continue;
    try {
      const text = await source.text();
      if (!text.trim()) continue;
      try {
        return JSON.parse(text) as unknown;
      } catch {
        return text;
      }
    } catch {
      // This copy of the body is already consumed.
    }
  }
  return null;
}

/** Prefer a structured function error over the generic supabase-js status message. */
export async function readEdgeFunctionErrorMessage(
  error: unknown,
  data: unknown,
  fallback: string,
): Promise<string> {
  const dataMessage = messageFromEdgeBody(data);
  if (dataMessage) return dataMessage;

  if (error && typeof error === 'object') {
    const fnError = error as { message?: string; context?: unknown };
    if (isEdgeResponseLike(fnError.context)) {
      const bodyMessage = messageFromEdgeBody(await readEdgeResponseBody(fnError.context));
      if (bodyMessage) return bodyMessage;
    }
    if (fnError.message) return fnError.message;
  }

  return fallback;
}

/** Map opaque RN fetch failures to actionable Supabase guidance. */
export function formatSupabaseNetworkError(error: unknown): string {
  const configError = getSupabaseConfigError();
  if (configError) return configError;

  // PostgREST errors are plain objects; String() would give "[object Object]".
  const message = (error as { message?: unknown } | null | undefined)?.message;
  const msg = typeof message === 'string' ? message : String(error);
  if (/network request failed/i.test(msg) || /failed to fetch/i.test(msg)) {
    return (
      'Cannot reach Supabase (Network request failed). Check that EXPO_PUBLIC_SUPABASE_URL ' +
      'is correct, the project is not paused/deleted in the Supabase dashboard, and the device has internet.'
    );
  }
  return msg;
}
