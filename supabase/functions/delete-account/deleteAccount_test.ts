import { assert, assertEquals, assertRejects } from 'jsr:@std/assert@1';

import { revokeAppleToken } from './appleRevoke.ts';
import { deleteAccount, readAppleToken, type RevokeApple } from './deleteAccount.ts';
import type { Admin } from './purgeAccount.ts';

const userId = 'user-1';
const HEADERS = { 'Access-Control-Allow-Origin': '*' };

function fakeAdmin(log: string[], fail: { purge?: boolean; authDelete?: boolean } = {}): Admin {
  return {
    rpc: (name: string) =>
      Promise.resolve(
        fail.purge
          ? { data: null, error: { message: 'boom' } }
          : { data: name === 'account_private_illustration_paths' ? [] : {}, error: null },
      ),
    from: () => ({ delete: () => ({ eq: () => Promise.resolve({ count: 1, error: null }) }) }),
    storage: { from: () => ({ remove: () => Promise.resolve({ data: [], error: null }) }) },
    auth: {
      admin: {
        deleteUser: (id: string) => {
          log.push(`deleteUser:${id}`);
          return Promise.resolve({ error: fail.authDelete ? { message: 'nope' } : null });
        },
      },
    },
  } as unknown as Admin;
}

function recordingRevoke(log: string[], result = true): RevokeApple {
  return (token) => {
    log.push(`revoke:${String(token)}`);
    return Promise.resolve(result);
  };
}

async function quietly<T>(run: () => Promise<T>): Promise<T> {
  const original = console.error;
  console.error = () => {};
  try {
    return await run();
  } finally {
    console.error = original;
  }
}

function run(log: string[], appleToken: unknown, fail = {}, revoke = recordingRevoke(log)): Promise<Response> {
  return quietly(() =>
    deleteAccount({ admin: fakeAdmin(log, fail), userId, appleToken, requestId: 'req12345', headers: HEADERS, revoke })
  );
}

Deno.test('without an Apple token nothing is revoked and the body is unchanged', async () => {
  for (const absent of [undefined, null]) {
    const log: string[] = [];
    const response = await run(log, absent);
    assertEquals(response.status, 200);
    assertEquals(response.headers.get('Access-Control-Allow-Origin'), '*');
    assertEquals(Object.keys(await response.json()), ['success', 'user_id', 'deleted', 'storage_failed']);
    assertEquals(log, ['deleteUser:user-1']);
  }
});

Deno.test('the token is revoked only after the auth user is deleted', async () => {
  const log: string[] = [];
  const response = await run(log, 'apple-token');
  assertEquals(response.status, 200);
  assertEquals((await response.json()).apple_revoked, true);
  assertEquals(log, ['deleteUser:user-1', 'revoke:apple-token']);
});

Deno.test('a failed auth delete never revokes', async () => {
  const log: string[] = [];
  const response = await run(log, 'apple-token', { authDelete: true });
  assertEquals(response.status, 500);
  assertEquals((await response.json()).error, 'auth_delete_failed');
  assertEquals(log, ['deleteUser:user-1']);
});

Deno.test('a failed purge neither deletes the auth user nor revokes', async () => {
  const log: string[] = [];
  // The purge throws its ready-made 500 Response, which index.ts returns as it is.
  const thrown: unknown = await assertRejects(() => run(log, 'apple-token', { purge: true }));
  assert(thrown instanceof Response);
  assertEquals(thrown.status, 500);
  assertEquals(log, []);
});

Deno.test('a failed revocation still reports the deletion as done', async () => {
  const log: string[] = [];
  const response = await run(log, 'apple-token', {}, recordingRevoke(log, false));
  assertEquals(response.status, 200);
  const body = await response.json();
  assertEquals([body.success, body.apple_revoked], [true, false]);
});

Deno.test('Apple down or unconfigured does not fail the deletion', async () => {
  const down = (() => Promise.reject(new TypeError('offline'))) as unknown as typeof fetch;
  const revoke: RevokeApple = (token, requestId) =>
    revokeAppleToken(token, requestId, { env: () => undefined, fetch: down });
  const response = await run([], 'apple-token', {}, revoke);
  assertEquals(response.status, 200);
  assertEquals((await response.json()).apple_revoked, false);
});

Deno.test('the token is read from the JSON body; anything else means no token', async () => {
  const request = (body?: string) => new Request('https://x.test', { method: 'POST', body });
  assertEquals(await readAppleToken(request('{"apple_refresh_token":"abc"}')), 'abc');
  for (const body of [undefined, '', '{}', 'not json', 'null', '"abc"', '{"user_id":"other"}']) {
    assertEquals(await readAppleToken(request(body)), undefined);
  }
});
