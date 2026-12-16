import { assert, assertEquals, assertFalse } from 'jsr:@std/assert@1';

import { createAppleClientSecret, revokeAppleToken, type AppleRevokeDeps } from './appleRevoke.ts';

const TOKEN = 'r.apple-refresh-token-value';

async function testKey(): Promise<{ pem: string; body: string; publicKey: CryptoKey }> {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const der = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
  const body = btoa(String.fromCharCode(...der));
  const lines = body.match(/.{1,64}/g)!.join('\n');
  return { pem: `-----BEGIN PRIVATE KEY-----\n${lines}\n-----END PRIVATE KEY-----\n`, body, publicKey: pair.publicKey };
}

function secrets(pem: string, overrides: Record<string, string | undefined> = {}): AppleRevokeDeps['env'] {
  const values: Record<string, string | undefined> = {
    APPLE_TEAM_ID: 'TEAM123456',
    APPLE_KEY_ID: 'KEY1234567',
    APPLE_PRIVATE_KEY: pem,
    APPLE_SERVICES_ID: 'com.example.signin',
    ...overrides,
  };
  return (name) => values[name];
}

function decode(part: string): Uint8Array<ArrayBuffer> {
  const base64 = part.replaceAll('-', '+').replaceAll('_', '/');
  return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
}

const decodeJson = (part: string): unknown => JSON.parse(new TextDecoder().decode(decode(part)));

async function captureLogs<T>(run: () => Promise<T>): Promise<{ result: T; logs: string }> {
  const { log, warn, error } = console;
  const lines: string[] = [];
  const keep = (...args: unknown[]) => void lines.push(args.map(String).join(' '));
  console.log = keep;
  console.warn = keep;
  console.error = keep;
  try {
    const result = await run();
    return { result, logs: lines.join('\n') };
  } finally {
    Object.assign(console, { log, warn, error });
  }
}

type Call = { url: string; init: RequestInit };

function fakeFetch(calls: Call[], respond: (init: RequestInit) => Promise<Response>): typeof fetch {
  return ((url: string, init: RequestInit) => {
    calls.push({ url, init });
    return respond(init);
  }) as unknown as typeof fetch;
}

const ok = () => Promise.resolve(new Response(null, { status: 200 }));

Deno.test('the client secret is an ES256 JWT with Apple claims, signed by the key', async () => {
  const key = await testKey();
  const jwt = await createAppleClientSecret(
    { teamId: 'TEAM123456', keyId: 'KEY1234567', privateKey: key.pem, servicesId: 'com.example.signin' },
    1_800_000_000,
  );
  const [header, payload, signature] = jwt.split('.');
  assertEquals(decodeJson(header), { alg: 'ES256', kid: 'KEY1234567' });
  assertEquals(decodeJson(payload), {
    iss: 'TEAM123456',
    iat: 1_800_000_000,
    exp: 1_800_000_300,
    aud: 'https://appleid.apple.com',
    sub: 'com.example.signin',
  });
  assert(
    await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      key.publicKey,
      decode(signature),
      new TextEncoder().encode(`${header}.${payload}`),
    ),
  );
});

Deno.test('a key stored with literal \\n sequences still signs', async () => {
  const key = await testKey();
  const jwt = await createAppleClientSecret(
    { teamId: 't', keyId: 'k', privateKey: key.pem.replaceAll('\n', '\\n'), servicesId: 's' },
    1,
  );
  assertEquals(jwt.split('.').length, 3);
});

Deno.test('revoke posts the refresh token to Apple as a form and reports success', async () => {
  const key = await testKey();
  const calls: Call[] = [];
  const { result, logs } = await captureLogs(() =>
    revokeAppleToken(TOKEN, 'req12345', { env: secrets(key.pem), fetch: fakeFetch(calls, ok) })
  );

  assertEquals(result, true);
  assertEquals(calls.length, 1);
  assertEquals(calls[0].url, 'https://appleid.apple.com/auth/revoke');
  assertEquals(calls[0].init.method, 'POST');
  assertEquals(
    new Headers(calls[0].init.headers).get('content-type'),
    'application/x-www-form-urlencoded',
  );
  const form = new URLSearchParams(String(calls[0].init.body));
  assertEquals(form.get('client_id'), 'com.example.signin');
  assertEquals(form.get('token'), TOKEN);
  assertEquals(form.get('token_type_hint'), 'refresh_token');
  assertEquals(form.get('client_secret')?.split('.').length, 3);
  assertEquals(logs, '');
});

Deno.test('a refusal from Apple is false and logs the status only', async () => {
  const key = await testKey();
  const { result, logs } = await captureLogs(() =>
    revokeAppleToken(TOKEN, 'req12345', {
      env: secrets(key.pem),
      fetch: fakeFetch([], () => Promise.resolve(new Response(`{"error":"invalid_client","echo":"${TOKEN}"}`, { status: 400 }))),
    })
  );
  assertEquals(result, false);
  assert(logs.includes('"code":"rejected"') && logs.includes('"status":400') && logs.includes('req12345'));
  assertFalse(logs.includes(TOKEN));
});

Deno.test('a network failure is false, not a throw, and leaks no token', async () => {
  const key = await testKey();
  const failures: Array<() => Promise<Response>> = [
    () => Promise.reject(new TypeError(`connect failed for ${TOKEN}`)),
    () => {
      throw new Error(TOKEN);
    },
  ];
  for (const failure of failures) {
    const { result, logs } = await captureLogs(() =>
      revokeAppleToken(TOKEN, 'req12345', { env: secrets(key.pem), fetch: fakeFetch([], failure) })
    );
    assertEquals(result, false);
    assert(logs.includes('"code":"unreachable"'));
    assertFalse(logs.includes(TOKEN));
  }
});

Deno.test('an Apple call that hangs is aborted after the timeout', async () => {
  const key = await testKey();
  const hang = (init: RequestInit) =>
    new Promise<Response>((_, reject) => {
      init.signal?.addEventListener('abort', () => reject(init.signal?.reason));
    });
  const { result, logs } = await captureLogs(() =>
    revokeAppleToken(TOKEN, 'req12345', { env: secrets(key.pem), fetch: fakeFetch([], hang), timeoutMs: 20 })
  );
  assertEquals(result, false);
  assert(logs.includes('"code":"unreachable"'));
});

Deno.test('each missing or blank secret skips the call', async () => {
  const key = await testKey();
  for (const name of ['APPLE_TEAM_ID', 'APPLE_KEY_ID', 'APPLE_PRIVATE_KEY', 'APPLE_SERVICES_ID']) {
    for (const value of [undefined, '  ']) {
      const calls: Call[] = [];
      const { result, logs } = await captureLogs(() =>
        revokeAppleToken(TOKEN, 'req12345', { env: secrets(key.pem, { [name]: value }), fetch: fakeFetch(calls, ok) })
      );
      assertEquals(result, false);
      assertEquals(calls.length, 0);
      assert(logs.includes('"code":"not_configured"'));
      assertFalse(logs.includes(TOKEN) || logs.includes(key.body.slice(0, 24)));
    }
  }
});

Deno.test('an unusable private key is false and the key is not logged', async () => {
  const calls: Call[] = [];
  const { result, logs } = await captureLogs(() =>
    revokeAppleToken(TOKEN, 'req12345', { env: secrets('not-a-real-key-material'), fetch: fakeFetch(calls, ok) })
  );
  assertEquals(result, false);
  assertEquals(calls.length, 0);
  assert(logs.includes('"code":"signing_failed"'));
  assertFalse(logs.includes('not-a-real-key-material'));
});

Deno.test('a token that is not a bounded non-empty string is never sent', async () => {
  const key = await testKey();
  for (const bad of ['', '   ', 'x'.repeat(2049), 42, {}, ['t'], true]) {
    const calls: Call[] = [];
    const { result, logs } = await captureLogs(() =>
      revokeAppleToken(bad, 'req12345', { env: secrets(key.pem), fetch: fakeFetch(calls, ok) })
    );
    assertEquals(result, false);
    assertEquals(calls.length, 0);
    assert(logs.includes('"code":"invalid_token"'));
  }
});
