import { assertEquals, assertFalse } from 'jsr:@std/assert@1';

import { unexpectedErrorResponse } from './errorCodes.ts';

const HEADERS = { 'Access-Control-Allow-Origin': '*' };

async function respond(error: unknown): Promise<{ status: number; body: Record<string, unknown> }> {
  const original = console.error;
  console.error = () => {};
  try {
    const response = unexpectedErrorResponse(error, 'req12345', HEADERS);
    return { status: response.status, body: await response.json() };
  } finally {
    console.error = original;
  }
}

Deno.test('codes the client already maps keep their exact text and 500 status', async () => {
  for (const code of ['ALLERGEN_VIOLATION', 'EXCLUDED_TITLE_REPEATED', 'pool_serve_failed']) {
    const { status, body } = await respond(new Error(code));
    assertEquals(status, 500);
    assertEquals(body.error, code);
  }
});

Deno.test('internal messages never reach the response', async () => {
  const postgrest = Object.assign(new Error('insert or update on table "recipes" violates foreign key'), {
    code: '23503',
    details: 'Key (user_id)=(11111111-2222) is not present in table "profiles".',
  });
  const values: unknown[] = [
    postgrest,
    new Error('OpenAI error: 401 {"error":{"message":"Incorrect API key provided: sk-abc"}}'),
    new Error('quota_count_missing'),
    new Error('invalid_reservation'),
    'raw string',
    { message: 'raw object' },
    undefined,
    null,
    12,
  ];
  for (const value of values) {
    const { status, body } = await respond(value);
    assertEquals(status, 500);
    assertEquals(body, { error: 'internal_error', request_id: 'req12345' });
    assertFalse(JSON.stringify(body).includes('recipes'));
  }
});
