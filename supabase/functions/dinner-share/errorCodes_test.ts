import { assertEquals, assertFalse } from 'jsr:@std/assert@1';

import { dinnerShareErrorResponse } from './errorCodes.ts';

const HEADERS = { 'Access-Control-Allow-Origin': '*' };

async function respond(error: unknown): Promise<{ status: number; body: Record<string, unknown> }> {
  const original = console.error;
  console.error = () => {};
  try {
    const response = dinnerShareErrorResponse(error, 'req12345', 'join', HEADERS);
    return { status: response.status, body: await response.json() };
  } finally {
    console.error = original;
  }
}

Deno.test('a missing server config is a fixed code and does not name the variables', async () => {
  const { status, body } = await respond(new Error('server_config_missing'));
  assertEquals(status, 500);
  assertEquals(body, { error: 'server_config_missing', request_id: 'req12345' });
});

Deno.test('invite_code_generation_failed keeps its code', async () => {
  const { status, body } = await respond(new Error('invite_code_generation_failed'));
  assertEquals(status, 500);
  assertEquals(body.error, 'invite_code_generation_failed');
});

Deno.test('PostgREST errors, other Errors and non-Error throws are internal_error without a code field', async () => {
  const postgrest = {
    message: 'permission denied for table dinner_shares',
    code: '42501',
    details: 'role service_role',
    hint: 'grant it',
  };
  for (const value of [postgrest, new Error('join_attempt_check_failed'), 'oops', 5, null, undefined]) {
    const { status, body } = await respond(value);
    assertEquals(status, 500);
    assertEquals(body, { error: 'internal_error', request_id: 'req12345' });
    assertFalse(JSON.stringify(body).includes('dinner_shares'));
  }
});
