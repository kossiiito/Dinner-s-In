export type ReservationOutcome =
  | { outcome: 'reserved'; id: string }
  | { outcome: 'replay'; id: string; recipeId: string | null }
  | { outcome: 'in_progress'; id: string }
  | { outcome: 'existing_failed'; id: string }
  | {
      outcome: 'quota_exceeded';
      error: string;
      limit: number;
      daily?: number;
      weekly?: number;
      monthly?: number;
    };

export type MeteredResult<T> = {
  ok: boolean;
  value: T;
  patch?: Record<string, unknown>;
};

type WriteResult = {
  error: { message: string } | null;
};

function readRecord(data: unknown): Record<string, unknown> {
  const parsed = typeof data === 'string' ? JSON.parse(data) as unknown : data;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('invalid_reservation');
  }
  return parsed as Record<string, unknown>;
}

function optionalCount(value: unknown): number | undefined {
  return typeof value === 'number' ? value : undefined;
}

export function parseReservation(data: unknown): ReservationOutcome {
  const row = readRecord(data);
  const id = typeof row.id === 'string' ? row.id : '';

  if (row.outcome === 'reserved' && id) {
    return { outcome: 'reserved', id };
  }
  if (row.outcome === 'replay' && id) {
    return {
      outcome: 'replay',
      id,
      recipeId: typeof row.recipe_id === 'string' ? row.recipe_id : null,
    };
  }
  if (row.outcome === 'in_progress' && id) {
    return { outcome: 'in_progress', id };
  }
  if (row.outcome === 'existing_failed' && id) {
    return { outcome: 'existing_failed', id };
  }
  if (row.outcome === 'quota_exceeded' && typeof row.error === 'string' && typeof row.limit === 'number') {
    const daily = optionalCount(row.daily);
    const weekly = optionalCount(row.weekly);
    const monthly = optionalCount(row.monthly);
    return {
      outcome: 'quota_exceeded',
      error: row.error,
      limit: row.limit,
      ...(daily !== undefined ? { daily } : {}),
      ...(weekly !== undefined ? { weekly } : {}),
      ...(monthly !== undefined ? { monthly } : {}),
    };
  }
  throw new Error('invalid_reservation');
}

export async function finalizeReservation(
  status: 'succeeded' | 'failed',
  patch: Record<string, unknown>,
  write: (values: Record<string, unknown>) => PromiseLike<WriteResult>,
): Promise<void> {
  const { error } = await write({ ...patch, status });
  if (error) throw new Error(error.message);
}

/**
 * Runs work that was reserved earlier. A thrown fetch, a non-JSON model
 * body, or any other failure finalizes the row as failed before the error
 * propagates, so the next reservation counts it.
 */
export async function runMeteredWork<T>(
  work: () => Promise<MeteredResult<T>>,
  finalize: (status: 'succeeded' | 'failed', patch: Record<string, unknown>) => Promise<void>,
): Promise<T> {
  let status: 'succeeded' | 'failed' = 'failed';
  let patch: Record<string, unknown> = {};
  try {
    const result = await work();
    if (result.ok) {
      status = 'succeeded';
      patch = result.patch ?? {};
    }
    return result.value;
  } finally {
    await finalize(status, status === 'succeeded' ? patch : {});
  }
}
