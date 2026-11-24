import { buildIllustrationPrompt } from '../recipe-illustration/illustrationPrompt.ts';

const BUCKET = 'recipe-illustrations';
const BATCH_SIZE = 3;
const IMAGE_TIMEOUT_MS = 90_000;
const IMAGE_URL = 'https://api.openai.com/v1/images/generations';
const POSITIVE_INT = /^[1-9]\d*$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface RpcResult {
  data: unknown;
  error: { message: string } | null;
}

export interface WorkerClient {
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<RpcResult>;
  storage: {
    from(bucket: string): {
      upload(
        path: string,
        body: Uint8Array,
        options: { contentType?: string; upsert?: boolean },
      ): PromiseLike<{ error: { message: string } | null }>;
      remove(paths: string[]): PromiseLike<{ error: { message: string } | null }>;
    };
  };
}

export interface WorkerDeps {
  generate(prompt: string): Promise<Uint8Array>;
  newId(): string;
}

export interface BatchResult {
  status: 'off' | 'idle' | 'done';
  claimed: number;
  succeeded: number;
  failed: number;
}

interface Job {
  attemptId: string;
  recipeId: string;
  title: string;
  steps: string[];
  ingredientNames: string[];
}

/** Missing, zero, negative or non-integer means the worker is off. */
export function parseDailyCap(raw: string | undefined): number | null {
  const value = raw?.trim() ?? '';
  if (!POSITIVE_INT.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

/** Constant-time compare of the Authorization header against "Bearer <secret>". */
export function isAuthorized(header: string | null, secret: string | undefined): boolean {
  if (!secret || !header) return false;
  const expected = new TextEncoder().encode(`Bearer ${secret}`);
  const actual = new TextEncoder().encode(header);
  let diff = expected.length ^ actual.length;
  const length = Math.max(expected.length, actual.length);
  for (let i = 0; i < length; i += 1) diff |= (expected[i] ?? 0) ^ (actual[i] ?? 0);
  return diff === 0;
}

export async function generatePoolImage(
  prompt: string,
  options: { apiKey: string | undefined; model: string; fetchFn?: (url: string, init: RequestInit) => Promise<Response> },
): Promise<Uint8Array> {
  const apiKey = options.apiKey?.trim();
  if (!apiKey) throw new Error('pool_image_failed');
  const fetchFn = options.fetchFn ?? fetch;

  const response = await fetchFn(IMAGE_URL, {
    method: 'POST',
    signal: AbortSignal.timeout(IMAGE_TIMEOUT_MS),
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: options.model,
      prompt,
      size: '1536x1024',
      quality: 'medium',
      output_format: 'jpeg',
      output_compression: 80,
    }),
  });
  if (!response.ok) throw new Error('pool_image_failed');

  const payload: unknown = await response.json();
  const first = (payload as { data?: unknown })?.data;
  const b64 = Array.isArray(first) ? (first[0] as { b64_json?: unknown } | undefined)?.b64_json : undefined;
  if (typeof b64 !== 'string' || !b64) throw new Error('pool_image_failed');

  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/**
 * Claims up to 3 pool rows, makes one picture for each and records the outcome.
 * The database owns eligibility, the daily cap and the set-once image_path rule.
 */
export async function runPoolImageBatch(
  client: WorkerClient,
  input: { dailyCap: number | null },
  deps: WorkerDeps,
): Promise<BatchResult> {
  if (input.dailyCap == null) return { status: 'off', claimed: 0, succeeded: 0, failed: 0 };

  const claim = await client.rpc('claim_pool_image_jobs', { p_daily_cap: input.dailyCap, p_batch: BATCH_SIZE });
  if (claim.error || !Array.isArray(claim.data)) throw new Error('pool_image_claim_failed');

  const jobs = claim.data.flatMap((row) => {
    const job = parseJob(row);
    return job ? [job] : [];
  });
  if (jobs.length === 0) return { status: 'idle', claimed: 0, succeeded: 0, failed: 0 };

  const outcomes = await Promise.all(jobs.map((job) => runJob(client, job, deps)));
  const succeeded = outcomes.filter(Boolean).length;
  return { status: 'done', claimed: jobs.length, succeeded, failed: jobs.length - succeeded };
}

async function runJob(client: WorkerClient, job: Job, deps: WorkerDeps): Promise<boolean> {
  let uploaded: string | null = null;
  try {
    const bytes = await deps.generate(
      buildIllustrationPrompt({
        title: job.title,
        ingredients: job.ingredientNames.map((name) => ({ name })),
        steps: job.steps,
      }),
    );

    const path = `pool/${job.recipeId}/${deps.newId()}.jpg`;
    const stored = await client.storage.from(BUCKET).upload(path, bytes, { contentType: 'image/jpeg', upsert: false });
    if (stored.error) throw new Error('pool_image_upload_failed');
    uploaded = path;

    const finished = await client.rpc('finish_pool_image', { p_attempt_id: job.attemptId, p_ok: true, p_path: path });
    if (finished.error) {
      // Unknown outcome: the row may already point at this object, so it stays.
      uploaded = null;
      return false;
    }
    if (finished.data !== true) {
      // The database refused the path (stale attempt, suppressed row, image already set).
      await removeQuietly(client, path);
      return false;
    }
    return true;
  } catch {
    if (uploaded == null) await reportFailure(client, job.attemptId);
    return false;
  }
}

async function reportFailure(client: WorkerClient, attemptId: string): Promise<void> {
  try {
    await client.rpc('finish_pool_image', { p_attempt_id: attemptId, p_ok: false, p_path: null });
  } catch {
    // The attempt stays pending and the next claim marks it stale.
  }
}

async function removeQuietly(client: WorkerClient, path: string): Promise<void> {
  try {
    await client.storage.from(BUCKET).remove([path]);
  } catch {
    // An unreferenced object is harmless.
  }
}

function parseJob(row: unknown): Job | null {
  if (!row || typeof row !== 'object') return null;
  const record = row as Record<string, unknown>;
  const attemptId = typeof record.attempt_id === 'string' ? record.attempt_id.toLowerCase() : '';
  const recipeId = typeof record.recipe_id === 'string' ? record.recipe_id.toLowerCase() : '';
  if (!UUID.test(attemptId) || !UUID.test(recipeId) || typeof record.title !== 'string') return null;
  return {
    attemptId,
    recipeId,
    title: record.title,
    steps: stringList(record.steps),
    ingredientNames: stringList(record.ingredient_names),
  };
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}
