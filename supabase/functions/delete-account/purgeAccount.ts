import { createClient } from 'jsr:@supabase/supabase-js@2';

import { describeError, jsonErrorResponse, newRequestId } from '../_shared/errorResponse.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

export type Admin = ReturnType<typeof createClient>;
export type DeletedCounts = Record<string, number>;
export type PurgeResult = { deleted: DeletedCounts; storage_failed: number };

const ILLUSTRATION_BUCKET = 'recipe-illustrations';
// Storage deletes take a bounded prefix list per request.
const REMOVE_BATCH = 100;

/** Tables owned 1:1 by the account, deleted by a plain user-id match. */
const OWNED_TABLES: Array<{ table: string; column: string }> = [
  { table: 'nutrition_logs', column: 'user_id' },
  { table: 'nutrition_profiles', column: 'user_id' },
  { table: 'receipt_scans', column: 'user_id' },
  { table: 'recipe_illustration_usage', column: 'user_id' },
  { table: 'favorites', column: 'user_id' },
  { table: 'shopping_items', column: 'user_id' },
  { table: 'pantry_items', column: 'user_id' },
  { table: 'weekly_plans', column: 'user_id' },
  { table: 'meal_generations', column: 'user_id' },
  { table: 'subscriptions', column: 'user_id' },
  { table: 'analytics_events', column: 'user_id' },
  { table: 'member_profiles', column: 'owner_user_id' },
  { table: 'preferences', column: 'user_id' },
];

/** A failed purge step: the table and cause stay server-side; the client only gets a fixed code. */
class PurgeFailure extends Error {
  constructor(
    readonly table: string,
    readonly counts: DeletedCounts,
    cause: unknown,
  ) {
    super('delete_failed', { cause });
    this.name = 'PurgeFailure';
  }
}

function failureResponse(failure: PurgeFailure, requestId: string): Response {
  console.error(
    '[delete-account]',
    JSON.stringify({
      request_id: requestId,
      action: `purge:${failure.table}`,
      ...describeError(failure.cause),
      deleted: failure.counts,
    }),
  );
  return jsonErrorResponse('delete_failed', 500, requestId, corsHeaders);
}

async function deleteWhere(
  admin: Admin,
  table: string,
  column: string,
  userId: string,
  counts: DeletedCounts,
): Promise<void> {
  const { count, error } = await admin
    .from(table)
    .delete({ count: 'exact' })
    .eq(column, userId);

  if (error) throw new PurgeFailure(table, counts, error);
  counts[table] = (counts[table] ?? 0) + (count ?? 0);
}

/**
 * Detach the account from dinner-share sessions before its rows are removed.
 * Order matters: profile attachments -> own membership -> sessions it hosts.
 */
async function unwindDinnerShares(admin: Admin, userId: string, counts: DeletedCounts): Promise<void> {
  await deleteWhere(admin, 'dinner_share_profiles', 'added_by', userId, counts);
  await deleteWhere(admin, 'dinner_share_members', 'user_id', userId, counts);
  await deleteWhere(admin, 'dinner_shares', 'host_user_id', userId, counts);
}

/**
 * Favorite illustrations only this account references live in a public bucket, and the
 * favorites rows are the only pointer to them, so the paths are read before favorites go.
 */
async function readPrivateIllustrationPaths(
  admin: Admin,
  userId: string,
  counts: DeletedCounts,
): Promise<string[]> {
  // The untyped service client types rpc args as undefined.
  const { data, error } = await admin.rpc('account_private_illustration_paths', {
    p_user_id: userId,
  } as never);
  if (error) throw new PurgeFailure('favorites', counts, error);

  const rows: unknown[] = Array.isArray(data) ? data : [];
  return rows.filter((path): path is string => typeof path === 'string');
}

/**
 * Runs after the database rows are gone, so a failed deletion never leaves a living
 * account with broken pictures. Storage is not transactional: a failed batch is counted
 * and its paths logged (recipe and object ids only), since no row points at them any
 * more. An object already gone is not a failure.
 */
async function removeIllustrations(paths: string[], admin: Admin, counts: DeletedCounts): Promise<number> {
  let removed = 0;
  let failed = 0;
  for (let start = 0; start < paths.length; start += REMOVE_BATCH) {
    const batch = paths.slice(start, start + REMOVE_BATCH);
    const { data: objects, error } = await admin.storage.from(ILLUSTRATION_BUCKET).remove(batch);
    if (error) {
      failed += batch.length;
      console.error('delete-account: illustrations not removed', error.message, batch.join(','));
      continue;
    }
    removed += objects?.length ?? 0;
  }
  counts.recipe_illustration_objects = removed;
  return failed;
}

/** Private and draft pool rows of this creator, with their dependents, in one transaction. */
async function purgePoolRows(admin: Admin, userId: string, counts: DeletedCounts): Promise<void> {
  const { data, error } = await admin.rpc('delete_account_pool_rows', { p_user_id: userId } as never);
  if (error) throw new PurgeFailure('recipe_pool', counts, error);

  const result = (data ?? {}) as Record<string, unknown>;
  for (const key of ['recipe_pool', 'recommendation_serves']) {
    const value = result[key];
    counts[key] = typeof value === 'number' ? value : 0;
  }
}

/**
 * Deletes every row of the account, ending with the profile, then its private storage
 * objects. A database failure throws a 500 Response with a fixed code and the request id (table and counts are logged); the caller
 * deletes the auth user only after this resolves.
 */
export async function purgeAccountData(
  admin: Admin,
  userId: string,
  requestId: string = newRequestId(),
): Promise<PurgeResult> {
  const counts: DeletedCounts = {};
  try {
    return await purgeSteps(admin, userId, counts);
  } catch (error) {
    if (error instanceof PurgeFailure) throw failureResponse(error, requestId);
    throw error;
  }
}

async function purgeSteps(admin: Admin, userId: string, counts: DeletedCounts): Promise<PurgeResult> {
  const illustrationPaths = await readPrivateIllustrationPaths(admin, userId, counts);
  await purgePoolRows(admin, userId, counts);
  await unwindDinnerShares(admin, userId, counts);
  for (const { table, column } of OWNED_TABLES) {
    await deleteWhere(admin, table, column, userId, counts);
  }
  await deleteWhere(admin, 'profiles', 'id', userId, counts);
  const storageFailed = await removeIllustrations(illustrationPaths, admin, counts);

  return { deleted: counts, storage_failed: storageFailed };
}
