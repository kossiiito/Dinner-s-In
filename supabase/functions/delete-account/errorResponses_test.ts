import { assertEquals, assertFalse } from 'jsr:@std/assert@1';

import { authDeleteFailedResponse, deleteAccountUnexpectedResponse } from './errorResponses.ts';

const HEADERS = { 'Access-Control-Allow-Origin': '*' };

async function quietly<T>(run: () => Promise<T>): Promise<T> {
  const original = console.error;
  console.error = () => {};
  try {
    return await run();
  } finally {
    console.error = original;
  }
}

Deno.test('a failed auth delete reports a fixed code, the request id and the storage count only', async () => {
  const authError = { message: 'User not found for jane@example.com', status: 404, code: 'user_not_found' };
  const response = await quietly(async () => authDeleteFailedResponse(authError, 'req12345', 2, { favorites: 3 }, HEADERS));
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: 'auth_delete_failed', request_id: 'req12345', storage_failed: 2 });
});

Deno.test('an unexpected failure is internal_error and leaks neither message nor table names', async () => {
  const leak = Object.assign(new Error('relation "profiles" does not exist'), { code: '42P01' });
  for (const value of [leak, 'oops', 3, null, undefined]) {
    const response = await quietly(async () => deleteAccountUnexpectedResponse(value, 'req12345', HEADERS));
    assertEquals(response.status, 500);
    const body = await response.json();
    assertEquals(body, { error: 'internal_error', request_id: 'req12345' });
    assertFalse(JSON.stringify(body).includes('profiles'));
  }
});
