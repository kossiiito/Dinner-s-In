import { assert, assertEquals, assertFalse, assertMatch, assertNotMatch } from 'jsr:@std/assert@1';

import {
  describeError,
  isTimeoutError,
  logServerError,
  newRequestId,
  publicErrorResponse,
  resolvePublicError,
} from './errorResponse.ts';

const KNOWN = { share_full: 409, quota_exceeded: 429 } as const;
const HEADERS = { 'Access-Control-Allow-Origin': '*' };

function captureErrors(run: () => void): string[] {
  const original = console.error;
  const lines: string[] = [];
  console.error = (...args: unknown[]) => {
    lines.push(args.map((arg) => String(arg)).join(' '));
  };
  try {
    run();
  } finally {
    console.error = original;
  }
  return lines;
}

Deno.test('request ids are short, hex and different per call', () => {
  const a = newRequestId();
  const b = newRequestId();
  assertMatch(a, /^[0-9a-f]{8}$/);
  assert(a !== b);
});

Deno.test('known codes match by exact message, not by substring', () => {
  assertEquals(resolvePublicError(new Error('share_full'), KNOWN), { code: 'share_full', status: 409, known: true });
  assertEquals(resolvePublicError({ message: 'quota_exceeded' }, KNOWN), {
    code: 'quota_exceeded',
    status: 429,
    known: true,
  });
  assertEquals(resolvePublicError('share_full', KNOWN).code, 'share_full');
  assertEquals(resolvePublicError({ message: 'x', code: 'share_full' }, KNOWN).code, 'share_full');
  assertEquals(resolvePublicError(new Error('the share_full flag was set'), KNOWN), {
    code: 'internal_error',
    status: 500,
    known: false,
  });
});

Deno.test('unknown and non-Error values become internal_error', () => {
  for (const value of [undefined, null, 42, true, {}, [], Symbol('x'), 'OpenAI error: 401 {"error":{"message":"Incorrect API key sk-abc"}}']) {
    assertEquals(resolvePublicError(value, KNOWN), { code: 'internal_error', status: 500, known: false });
  }
});

Deno.test('Object.prototype names are not known codes', () => {
  assertEquals(resolvePublicError(new Error('constructor'), KNOWN).code, 'internal_error');
  assertEquals(resolvePublicError(new Error('toString'), KNOWN).code, 'internal_error');
});

Deno.test('the response carries the code and request id and nothing else', async () => {
  const original = console.error;
  console.error = () => {};
  try {
    const leak = Object.assign(new Error('relation "profiles" does not exist for jane@example.com'), {
      code: '42P01',
      details: 'Key (user_id)=(abc) already exists',
    });
    const response = publicErrorResponse(leak, KNOWN, 'req12345', 'test', 'act', HEADERS);
    assertEquals(response.status, 500);
    assertEquals(response.headers.get('Content-Type'), 'application/json');
    assertEquals(response.headers.get('Access-Control-Allow-Origin'), '*');
    assertEquals(await response.json(), { error: 'internal_error', request_id: 'req12345' });

    const known = publicErrorResponse(new Error('share_full'), KNOWN, 'req12345', 'test', 'act', HEADERS);
    assertEquals(known.status, 409);
    assertEquals(await known.json(), { error: 'share_full', request_id: 'req12345' });
  } finally {
    console.error = original;
  }
});

Deno.test('describeError redacts emails, bearer tokens, JWTs and API keys and bounds the length', () => {
  const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0.c2lnbmF0dXJl';
  const message =
    `failed for jane.doe@example.com with Bearer abc.def-123 and ${jwt} and sk-proj-AbCd1234 ` + 'x'.repeat(500);
  const described = describeError(new Error(message));
  assertNotMatch(described.message, /jane\.doe|example\.com|abc\.def-123|eyJ|sk-proj/);
  assert(described.message.length <= 200);
  assertMatch(described.message, /\[redacted\]/);
});

Deno.test('describeError keeps the SQLSTATE and status but never details or hint', () => {
  const postgrest = {
    message: 'duplicate key value violates unique constraint',
    code: '23505',
    details: 'Key (email)=(jane@example.com) already exists.',
    hint: 'allergy: peanuts',
    status: 409,
  };
  const described = describeError(postgrest);
  assertEquals(described.code, '23505');
  assertEquals(described.status, 409);
  assertFalse(JSON.stringify(described).includes('jane@example.com'));
  assertFalse(JSON.stringify(described).includes('peanuts'));
});

Deno.test('describeError survives thrown strings, numbers, null and circular objects', () => {
  const circular: Record<string, unknown> = {};
  circular.self = circular;
  for (const value of ['plain text', 42, null, undefined, circular, Symbol('s')]) {
    const described = describeError(value);
    assertEquals(typeof described.message, 'string');
  }
  assertEquals(describeError(null).message, 'non_error_thrown');
});

Deno.test('describeError names the cause type without its text', () => {
  const error = new Error('ai_unavailable', { cause: new TypeError('connect to 10.0.0.1 failed') });
  const described = describeError(error);
  assertEquals(described.cause, 'TypeError');
  assertFalse(JSON.stringify(described).includes('10.0.0.1'));
});

Deno.test('logServerError writes one line with the request id and no secrets', () => {
  const error = Object.assign(new Error('boom jane@example.com Bearer secret-token'), { code: 'XX000' });
  const lines = captureErrors(() => logServerError('receipt-scan', 'req12345', 'scan', error));
  assertEquals(lines.length, 1);
  assertMatch(lines[0], /receipt-scan/);
  assertMatch(lines[0], /req12345/);
  assertMatch(lines[0], /XX000/);
  assertNotMatch(lines[0], /jane@example|secret-token/);
});

Deno.test('isTimeoutError recognises timeouts and aborts only', () => {
  assert(isTimeoutError(new DOMException('slow', 'TimeoutError')));
  assert(isTimeoutError(new DOMException('stop', 'AbortError')));
  assert(isTimeoutError(new Error('request timed out')));
  assertFalse(isTimeoutError(new Error('share_full')));
  assertFalse(isTimeoutError(null));
  assertFalse(isTimeoutError('timeout'));
});
