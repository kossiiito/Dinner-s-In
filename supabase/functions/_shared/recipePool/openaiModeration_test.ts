import { assertEquals } from 'jsr:@std/assert@1';

import { moderateText, type ModerationFetch } from './openaiModeration.ts';

const KEY = 'test-key-not-real';

function fake(respond: () => Response | Promise<Response>) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const fetchFn: ModerationFetch = (url, init) => {
    calls.push({ url, init });
    return Promise.resolve(respond());
  };
  return { calls, fetchFn };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

Deno.test('a clean result posts the omni model with a timeout', async () => {
  const { calls, fetchFn } = fake(() => json({ results: [{ flagged: false }] }));
  assertEquals(await moderateText('Boil pasta.', KEY, fetchFn), 'clean');
  assertEquals(calls.length, 1);
  assertEquals(calls[0].url, 'https://api.openai.com/v1/moderations');
  assertEquals(calls[0].init.method, 'POST');
  const headers = new Headers(calls[0].init.headers);
  assertEquals(headers.get('Authorization'), `Bearer ${KEY}`);
  assertEquals(headers.get('Content-Type'), 'application/json');
  assertEquals(JSON.parse(String(calls[0].init.body)), { model: 'omni-moderation-latest', input: 'Boil pasta.' });
  assertEquals(calls[0].init.signal instanceof AbortSignal, true);
});

Deno.test('a flagged result is flagged', async () => {
  const { fetchFn } = fake(() => json({ results: [{ flagged: true }] }));
  assertEquals(await moderateText('x', KEY, fetchFn), 'flagged');
});

Deno.test('a missing key is unavailable and makes no call', async () => {
  const { calls, fetchFn } = fake(() => json({ results: [{ flagged: false }] }));
  assertEquals(await moderateText('x', undefined, fetchFn), 'unavailable');
  assertEquals(await moderateText('x', '  ', fetchFn), 'unavailable');
  assertEquals(calls.length, 0);
});

Deno.test('errors, odd bodies and throws are unavailable', async () => {
  assertEquals(await moderateText('x', KEY, fake(() => json({ error: 'busy' }, 429)).fetchFn), 'unavailable');
  assertEquals(await moderateText('x', KEY, fake(() => json({ results: [] })).fetchFn), 'unavailable');
  assertEquals(await moderateText('x', KEY, fake(() => json({ results: [{ flagged: 'yes' }] })).fetchFn), 'unavailable');
  assertEquals(await moderateText('x', KEY, fake(() => new Response('not json')).fetchFn), 'unavailable');
  const throwing: ModerationFetch = () => Promise.reject(new DOMException('timed out', 'TimeoutError'));
  assertEquals(await moderateText('x', KEY, throwing), 'unavailable');
});

Deno.test('empty text is unavailable and makes no call', async () => {
  const { calls, fetchFn } = fake(() => json({ results: [{ flagged: false }] }));
  assertEquals(await moderateText('   ', KEY, fetchFn), 'unavailable');
  assertEquals(calls.length, 0);
});
