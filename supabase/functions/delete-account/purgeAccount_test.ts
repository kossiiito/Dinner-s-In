import { assertEquals, assertInstanceOf, assertRejects } from 'jsr:@std/assert@1';

import { purgeAccountData, type Admin } from './purgeAccount.ts';

const userId = 'user-1';

type Options = {
  paths?: string[];
  pathsError?: boolean;
  poolError?: boolean;
  removeError?: boolean;
  removeMissing?: number;
};

function fakeAdmin(options: Options, log: string[]): Admin {
  return {
    rpc: (name: string, args: Record<string, unknown>) => {
      log.push(`rpc:${name}:${String(args.p_user_id)}`);
      if (name === 'account_private_illustration_paths') {
        if (options.pathsError) return Promise.resolve({ data: null, error: { message: 'boom' } });
        return Promise.resolve({ data: options.paths ?? [], error: null });
      }
      if (name === 'delete_account_pool_rows') {
        if (options.poolError) return Promise.resolve({ data: null, error: { message: 'boom' } });
        return Promise.resolve({ data: { recipe_pool: 3, recommendation_serves: 1 }, error: null });
      }
      return Promise.reject(new Error(`unexpected rpc ${name}`));
    },
    from: (table: string) => ({
      delete: () => ({
        eq: (column: string, value: string) => {
          log.push(`delete:${table}:${column}=${value}`);
          return Promise.resolve({ count: 1, error: null });
        },
      }),
    }),
    storage: {
      from: (bucket: string) => ({
        remove: (paths: string[]) => {
          log.push(`remove:${bucket}:${paths.length}`);
          if (options.removeError) return Promise.resolve({ data: null, error: { message: 'storage down' } });
          const kept = paths.slice(0, paths.length - (options.removeMissing ?? 0));
          return Promise.resolve({ data: kept.map((name) => ({ name })), error: null });
        },
      }),
    },
  } as unknown as Admin;
}

function indexOf(log: string[], prefix: string): number {
  const index = log.findIndex((entry) => entry.startsWith(prefix));
  if (index < 0) throw new Error(`missing ${prefix} in ${log.join(', ')}`);
  return index;
}

Deno.test('paths are read before favorites go, pool rows before the profile, storage last', async () => {
  const log: string[] = [];
  const result = await purgeAccountData(fakeAdmin({ paths: ['r/a.jpg'] }, log), userId);

  const paths = indexOf(log, 'rpc:account_private_illustration_paths:user-1');
  const remove = indexOf(log, 'remove:recipe-illustrations:1');
  const pool = indexOf(log, 'rpc:delete_account_pool_rows:user-1');
  const favorites = indexOf(log, 'delete:favorites:user_id=user-1');
  const profile = indexOf(log, 'delete:profiles:id=user-1');

  assertEquals(paths < pool && paths < favorites, true);
  assertEquals(pool < profile && favorites < profile, true);
  // A failed database step must not cost a still-existing account its pictures.
  assertEquals(profile < remove, true);
  assertEquals(log[log.length - 1], 'remove:recipe-illustrations:1');
  assertEquals(result.deleted.recipe_pool, 3);
  assertEquals(result.deleted.recommendation_serves, 1);
  assertEquals(result.deleted.recipe_illustration_objects, 1);
  assertEquals(result.storage_failed, 0);
});

Deno.test('no private pictures means no storage call', async () => {
  const log: string[] = [];
  const result = await purgeAccountData(fakeAdmin({ paths: [] }, log), userId);

  assertEquals(log.some((entry) => entry.startsWith('remove:')), false);
  assertEquals(result.deleted.recipe_illustration_objects, 0);
  assertEquals(result.storage_failed, 0);
  assertEquals(log[log.length - 1], 'delete:profiles:id=user-1');
});

Deno.test('a storage failure is counted and the deletion still finishes', async () => {
  const log: string[] = [];
  const result = await purgeAccountData(fakeAdmin({ paths: ['r/a.jpg', 'r/b.jpg'], removeError: true }, log), userId);

  assertEquals(result.storage_failed, 2);
  assertEquals(result.deleted.recipe_illustration_objects, 0);
  assertEquals(log.includes('delete:profiles:id=user-1'), true);
});

Deno.test('objects already gone on a retry are not failures', async () => {
  const log: string[] = [];
  const result = await purgeAccountData(
    fakeAdmin({ paths: ['r/a.jpg', 'r/b.jpg'], removeMissing: 1 }, log),
    userId,
  );

  assertEquals(result.deleted.recipe_illustration_objects, 1);
  assertEquals(result.storage_failed, 0);
});

Deno.test('more than one batch of pictures is removed in chunks', async () => {
  const log: string[] = [];
  const paths = Array.from({ length: 150 }, (_, index) => `r/${index}.jpg`);
  const result = await purgeAccountData(fakeAdmin({ paths }, log), userId);

  assertEquals(log.filter((entry) => entry.startsWith('remove:')), [
    'remove:recipe-illustrations:100',
    'remove:recipe-illustrations:50',
  ]);
  assertEquals(result.deleted.recipe_illustration_objects, 150);
});

Deno.test('a pool purge failure stops before any profile data is deleted', async () => {
  const log: string[] = [];
  const error = await assertRejects(() => purgeAccountData(fakeAdmin({ poolError: true }, log), userId, 'req12345'));

  assertInstanceOf(error, Response);
  assertEquals((error as Response).status, 500);
  const body = await (error as Response).json();
  assertEquals(Object.keys(body).sort(), ['error', 'request_id']);
  assertEquals(body.error, 'delete_failed');
  assertEquals(body.request_id, 'req12345');
  assertEquals(log.some((entry) => entry.startsWith('delete:') || entry.startsWith('remove:')), false);
});

Deno.test('a later database failure leaves the pictures in place', async () => {
  const log: string[] = [];
  const admin = fakeAdmin({ paths: ['r/a.jpg'] }, log);
  const failing = {
    ...admin,
    from: (table: string) =>
      table === 'preferences'
        ? { delete: () => ({ eq: () => Promise.resolve({ count: null, error: { message: 'boom' } }) }) }
        : admin.from(table),
  } as unknown as Admin;

  const error = await assertRejects(() => purgeAccountData(failing, userId));

  assertInstanceOf(error, Response);
  assertEquals(log.some((entry) => entry.startsWith('remove:')), false);
  assertEquals(log.includes('delete:profiles:id=user-1'), false);
});

Deno.test('a path lookup failure stops before anything is deleted', async () => {
  const log: string[] = [];
  const error = await assertRejects(() => purgeAccountData(fakeAdmin({ pathsError: true }, log), userId));

  assertInstanceOf(error, Response);
  assertEquals(log.some((entry) => entry.startsWith('delete:') || entry.startsWith('remove:')), false);
  assertEquals(log.some((entry) => entry.startsWith('rpc:delete_account_pool_rows')), false);
});

Deno.test('a failure response never carries the database message, table or counts', async () => {
  const log: string[] = [];
  const admin = fakeAdmin({ paths: [] }, log);
  const failing = {
    ...admin,
    from: () => ({
      delete: () => ({
        eq: () =>
          Promise.resolve({
            count: null,
            error: { message: 'permission denied for table nutrition_logs', code: '42501', details: 'secret detail' },
          }),
      }),
    }),
  } as unknown as Admin;
  const original = console.error;
  const lines: string[] = [];
  console.error = (...args: unknown[]) => {
    lines.push(args.map((arg) => String(arg)).join(' '));
  };
  let error: unknown;
  try {
    error = await assertRejects(() => purgeAccountData(failing, userId, 'req12345'));
  } finally {
    console.error = original;
  }

  assertInstanceOf(error, Response);
  const text = await (error as Response).text();
  assertEquals(JSON.parse(text), { error: 'delete_failed', request_id: 'req12345' });
  assertEquals(lines.length, 1);
  assertEquals(lines[0].includes('req12345'), true);
  assertEquals(lines[0].includes('nutrition_logs'), true);
  assertEquals(lines[0].includes('secret detail'), false);
});
