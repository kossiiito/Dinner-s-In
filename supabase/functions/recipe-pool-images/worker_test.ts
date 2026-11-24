import { assert, assertEquals, assertRejects } from 'jsr:@std/assert@1';

import {
  generatePoolImage,
  isAuthorized,
  parseDailyCap,
  runPoolImageBatch,
  type WorkerClient,
  type WorkerDeps,
} from './worker.ts';

const RECIPE_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const RECIPE_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ATTEMPT_A = '11111111-1111-4111-8111-111111111111';
const ATTEMPT_B = '22222222-2222-4222-8222-222222222222';
const IMAGE_ID = '99999999-9999-4999-8999-999999999999';

type RpcCall = { fn: string; args: Record<string, unknown> };

interface FakeOptions {
  claim?: unknown;
  claimError?: boolean;
  finish?: (args: Record<string, unknown>) => { data: unknown; error: { message: string } | null };
  uploadError?: (path: string) => boolean;
}

function job(attemptId: string, recipeId: string, title = 'Lemon chicken'): Record<string, unknown> {
  return {
    attempt_id: attemptId,
    recipe_id: recipeId,
    title,
    steps: ['Roast the chicken.', 'Serve with lemon.'],
    ingredient_names: ['Chicken thigh', 'Lemon', 'Salt'],
  };
}

function fake(options: FakeOptions = {}) {
  const rpcs: RpcCall[] = [];
  const uploads: Array<{ bucket: string; path: string; contentType: string | undefined; upsert: boolean | undefined }> = [];
  const removed: string[] = [];
  const client: WorkerClient = {
    rpc(fn, args) {
      rpcs.push({ fn, args });
      if (fn === 'claim_pool_image_jobs') {
        if (options.claimError) return Promise.resolve({ data: null, error: { message: 'boom' } });
        return Promise.resolve({ data: options.claim ?? [], error: null });
      }
      return Promise.resolve(options.finish?.(args) ?? { data: true, error: null });
    },
    storage: {
      from(bucket) {
        return {
          upload(path, _body, opts) {
            uploads.push({ bucket, path, contentType: opts.contentType, upsert: opts.upsert });
            return Promise.resolve({ error: options.uploadError?.(path) ? { message: 'upload failed' } : null });
          },
          remove(paths) {
            removed.push(...paths);
            return Promise.resolve({ error: null });
          },
        };
      },
    },
  };
  return { client, rpcs, uploads, removed };
}

function deps(overrides: Partial<WorkerDeps> = {}): WorkerDeps & { prompts: string[] } {
  const prompts: string[] = [];
  return {
    prompts,
    generate: (prompt) => {
      prompts.push(prompt);
      return Promise.resolve(new Uint8Array([1, 2, 3]));
    },
    newId: () => IMAGE_ID,
    ...overrides,
  };
}

Deno.test('parseDailyCap accepts only positive integers', () => {
  assertEquals(parseDailyCap(undefined), null);
  assertEquals(parseDailyCap(''), null);
  assertEquals(parseDailyCap('0'), null);
  assertEquals(parseDailyCap('-3'), null);
  assertEquals(parseDailyCap('abc'), null);
  assertEquals(parseDailyCap('1.5'), null);
  assertEquals(parseDailyCap(' 20 '), 20);
});

Deno.test('isAuthorized compares the bearer secret exactly', () => {
  assert(isAuthorized('Bearer s3cret', 's3cret'));
  assert(!isAuthorized('Bearer s3cret!', 's3cret'));
  assert(!isAuthorized('Bearer s3cre', 's3cret'));
  assert(!isAuthorized('s3cret', 's3cret'));
  assert(!isAuthorized(null, 's3cret'));
  assert(!isAuthorized('Bearer ', ''));
  assert(!isAuthorized('Bearer anything', undefined));
});

Deno.test('batch is off with no cap and touches nothing', async () => {
  const { client, rpcs } = fake();
  const result = await runPoolImageBatch(client, { dailyCap: null }, deps());
  assertEquals(result.status, 'off');
  assertEquals(rpcs.length, 0);
});

Deno.test('batch is idle when nothing is claimed and never calls the image model', async () => {
  const { client, rpcs } = fake({ claim: [] });
  const d = deps();
  const result = await runPoolImageBatch(client, { dailyCap: 7 }, d);
  assertEquals(result, { status: 'idle', claimed: 0, succeeded: 0, failed: 0 });
  assertEquals(d.prompts.length, 0);
  assertEquals(rpcs, [{ fn: 'claim_pool_image_jobs', args: { p_daily_cap: 7, p_batch: 3 } }]);
});

Deno.test('a claimed job is generated, uploaded under pool/<id>/ and finished', async () => {
  const { client, rpcs, uploads, removed } = fake({ claim: [job(ATTEMPT_A, RECIPE_A)] });
  const d = deps();
  const result = await runPoolImageBatch(client, { dailyCap: 5 }, d);

  assertEquals(result, { status: 'done', claimed: 1, succeeded: 1, failed: 0 });
  assertEquals(d.prompts.length, 1);
  assert(d.prompts[0].includes('Chicken thigh'));
  assertEquals(uploads, [{
    bucket: 'recipe-illustrations',
    path: `pool/${RECIPE_A}/${IMAGE_ID}.jpg`,
    contentType: 'image/jpeg',
    upsert: false,
  }]);
  assertEquals(rpcs[1], {
    fn: 'finish_pool_image',
    args: { p_attempt_id: ATTEMPT_A, p_ok: true, p_path: `pool/${RECIPE_A}/${IMAGE_ID}.jpg` },
  });
  assertEquals(removed, []);
});

Deno.test('a refused finish deletes the uploaded object', async () => {
  const { client, removed } = fake({
    claim: [job(ATTEMPT_A, RECIPE_A)],
    finish: () => ({ data: false, error: null }),
  });
  const result = await runPoolImageBatch(client, { dailyCap: 5 }, deps());
  assertEquals(result.failed, 1);
  assertEquals(result.succeeded, 0);
  assertEquals(removed, [`pool/${RECIPE_A}/${IMAGE_ID}.jpg`]);
});

Deno.test('a finish error keeps the object, since the row may already point at it', async () => {
  const { client, removed } = fake({
    claim: [job(ATTEMPT_A, RECIPE_A)],
    finish: () => ({ data: null, error: { message: 'network' } }),
  });
  const result = await runPoolImageBatch(client, { dailyCap: 5 }, deps());
  assertEquals(result.failed, 1);
  assertEquals(removed, []);
});

Deno.test('an image model failure reports the attempt failed and uploads nothing', async () => {
  const { client, rpcs, uploads } = fake({ claim: [job(ATTEMPT_A, RECIPE_A)] });
  const result = await runPoolImageBatch(
    client,
    { dailyCap: 5 },
    deps({ generate: () => Promise.reject(new Error('timeout')) }),
  );
  assertEquals(result.failed, 1);
  assertEquals(uploads.length, 0);
  assertEquals(rpcs[1], {
    fn: 'finish_pool_image',
    args: { p_attempt_id: ATTEMPT_A, p_ok: false, p_path: null },
  });
});

Deno.test('an upload error reports the attempt failed and deletes nothing', async () => {
  const { client, rpcs, removed } = fake({
    claim: [job(ATTEMPT_A, RECIPE_A)],
    uploadError: () => true,
  });
  const result = await runPoolImageBatch(client, { dailyCap: 5 }, deps());
  assertEquals(result.failed, 1);
  assertEquals(removed, []);
  assertEquals(rpcs[1].args.p_ok, false);
});

Deno.test('one failing job does not stop the rest of the batch', async () => {
  const { client, rpcs } = fake({ claim: [job(ATTEMPT_A, RECIPE_A), job(ATTEMPT_B, RECIPE_B, 'Beef stew')] });
  let calls = 0;
  const result = await runPoolImageBatch(
    client,
    { dailyCap: 5 },
    deps({
      generate: () => {
        calls += 1;
        return calls === 1 ? Promise.reject(new Error('bad')) : Promise.resolve(new Uint8Array([1]));
      },
    }),
  );
  assertEquals(result, { status: 'done', claimed: 2, succeeded: 1, failed: 1 });
  const finished = rpcs.filter((call) => call.fn === 'finish_pool_image').map((call) => call.args.p_ok).sort();
  assertEquals(finished, [false, true]);
});

Deno.test('a malformed claim row is skipped and the valid one still runs', async () => {
  const { client, uploads } = fake({
    claim: [{ attempt_id: 'nope', recipe_id: RECIPE_A, title: 'x', steps: [], ingredient_names: [] }, job(ATTEMPT_B, RECIPE_B)],
  });
  const result = await runPoolImageBatch(client, { dailyCap: 5 }, deps());
  assertEquals(result.succeeded, 1);
  assertEquals(uploads.length, 1);
});

Deno.test('a claim error stops the batch', async () => {
  const { client } = fake({ claimError: true });
  await assertRejects(() => runPoolImageBatch(client, { dailyCap: 5 }, deps()));
});

Deno.test('generatePoolImage sends the model request and decodes the jpeg', async () => {
  let seen: { url: string; init: RequestInit } | null = null;
  const bytes = await generatePoolImage('a plate', {
    apiKey: 'k',
    model: 'img-model',
    fetchFn: (url, init) => {
      seen = { url, init };
      return Promise.resolve(new Response(JSON.stringify({ data: [{ b64_json: btoa('abc') }] })));
    },
  });
  assertEquals(Array.from(bytes), [97, 98, 99]);
  assertEquals(seen!.url, 'https://api.openai.com/v1/images/generations');
  const headers = seen!.init.headers as Record<string, string>;
  assertEquals(headers.Authorization, 'Bearer k');
  const body = JSON.parse(seen!.init.body as string);
  assertEquals(body.model, 'img-model');
  assertEquals(body.prompt, 'a plate');
  assertEquals(body.size, '1536x1024');
  assertEquals(body.output_format, 'jpeg');
});

Deno.test('generatePoolImage fails on a bad response, a missing image, a network error or no key', async () => {
  const ok = (payload: unknown) => () => Promise.resolve(new Response(JSON.stringify(payload)));
  await assertRejects(() =>
    generatePoolImage('p', { apiKey: 'k', model: 'm', fetchFn: () => Promise.resolve(new Response('no', { status: 500 })) })
  );
  await assertRejects(() => generatePoolImage('p', { apiKey: 'k', model: 'm', fetchFn: ok({ data: [{}] }) }));
  await assertRejects(() => generatePoolImage('p', { apiKey: 'k', model: 'm', fetchFn: ok({ data: [{ b64_json: '' }] }) }));
  await assertRejects(() =>
    generatePoolImage('p', { apiKey: 'k', model: 'm', fetchFn: () => Promise.reject(new DOMException('t', 'TimeoutError')) })
  );
  await assertRejects(() => generatePoolImage('p', { apiKey: '', model: 'm', fetchFn: ok({}) }));
});
