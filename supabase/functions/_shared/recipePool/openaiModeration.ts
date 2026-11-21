import type { ModerationVerdict } from './poolQa.ts';

export type ModerationFetch = (url: string, init: RequestInit) => Promise<Response>;

const MODERATION_URL = 'https://api.openai.com/v1/moderations';
const MODERATION_MODEL = 'omni-moderation-latest';
const MODERATION_TIMEOUT_MS = 10_000;

/** Fails closed: anything but an explicit flagged boolean is unavailable. */
export async function moderateText(
  text: string,
  apiKey: string | undefined,
  fetchFn: ModerationFetch = fetch,
): Promise<ModerationVerdict> {
  const key = apiKey?.trim();
  if (!key || !text.trim()) return 'unavailable';
  try {
    const response = await fetchFn(MODERATION_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: MODERATION_MODEL, input: text }),
      signal: AbortSignal.timeout(MODERATION_TIMEOUT_MS),
    });
    if (!response.ok) return 'unavailable';
    const body: unknown = await response.json();
    const flagged = firstFlagged(body);
    if (flagged == null) return 'unavailable';
    return flagged ? 'flagged' : 'clean';
  } catch {
    return 'unavailable';
  }
}

function firstFlagged(body: unknown): boolean | null {
  if (!body || typeof body !== 'object') return null;
  const results = (body as { results?: unknown }).results;
  if (!Array.isArray(results) || results.length === 0) return null;
  const first: unknown = results[0];
  if (!first || typeof first !== 'object') return null;
  const flagged = (first as { flagged?: unknown }).flagged;
  return typeof flagged === 'boolean' ? flagged : null;
}
