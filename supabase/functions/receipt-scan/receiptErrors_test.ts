import { assertEquals, assertFalse } from 'jsr:@std/assert@1';

import { openAiFailure, receiptErrorResponse } from './receiptErrors.ts';

const HEADERS = { 'Access-Control-Allow-Origin': '*' };

async function respond(error: unknown): Promise<{ status: number; body: Record<string, unknown> }> {
  const original = console.error;
  console.error = () => {};
  try {
    const response = receiptErrorResponse(error, 'req12345', HEADERS);
    return { status: response.status, body: await response.json() };
  } finally {
    console.error = original;
  }
}

Deno.test('an OpenAI HTTP failure is a fixed ai_unavailable and does not echo the status or body', async () => {
  const { status, body } = await respond(openAiFailure(401));
  assertEquals(status, 502);
  assertEquals(body, { error: 'ai_unavailable', request_id: 'req12345' });
});

Deno.test('openAiFailure keeps the upstream status for the server log only', () => {
  const error = openAiFailure(429);
  assertEquals(error.message, 'ai_unavailable');
  assertEquals((error as Error & { status?: number }).status, 429);
});

Deno.test('a model answer we cannot use is scan_failed', async () => {
  for (const message of ['scan_failed']) {
    const { status, body } = await respond(new Error(message));
    assertEquals(status, 502);
    assertEquals(body.error, 'scan_failed');
  }
});

Deno.test('timeouts and aborts are timeout with 504', async () => {
  for (const error of [new DOMException('slow', 'TimeoutError'), new DOMException('stop', 'AbortError')]) {
    const { status, body } = await respond(error);
    assertEquals(status, 504);
    assertEquals(body.error, 'timeout');
  }
});

Deno.test('a missing key, a PostgREST error and thrown non-Errors are internal_error', async () => {
  const postgrest = Object.assign(new Error('permission denied for table receipt_scans'), {
    code: '42501',
    details: 'user 11111111-2222 has no grant',
  });
  const values: unknown[] = [
    new Error('OPENAI_API_KEY not configured'),
    new Error('quota_count_missing'),
    new Error('invalid_reservation'),
    postgrest,
    { message: 'plain object' },
    'a string',
    7,
    null,
    undefined,
  ];
  for (const value of values) {
    const { status, body } = await respond(value);
    assertEquals(status, 500);
    assertEquals(body, { error: 'internal_error', request_id: 'req12345' });
    assertFalse(JSON.stringify(body).includes('receipt_scans'));
  }
});
