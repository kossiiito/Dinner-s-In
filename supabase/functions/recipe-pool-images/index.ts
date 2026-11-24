/**
 * Batch worker for pool recipe pictures. pg_cron reaches it through pg_net every 10 minutes.
 *
 * Off until RECIPE_POOL_IMAGE_DAILY_CAP is a positive integer. Callers must send
 * Authorization: Bearer POOL_IMAGE_WORKER_SECRET. The database decides which rows qualify,
 * enforces the daily cap and sets recipe_pool.image_path once.
 */
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'jsr:@supabase/supabase-js@2';

import { isAuthorized } from '../_shared/bearerAuth.ts';
import {
  generatePoolImage,
  parseDailyCap,
  runPoolImageBatch,
  type WorkerClient,
} from './worker.ts';

// Global from the Supabase edge runtime. waitUntil returns the task promise and must not be awaited.
declare const EdgeRuntime: {
  waitUntil<T>(promise: Promise<T>): Promise<T>;
};

const headers = { 'Content-Type': 'application/json' };

function respond(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers });
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return respond(405, { error: 'method_not_allowed' });
  if (!isAuthorized(req.headers.get('Authorization'), Deno.env.get('POOL_IMAGE_WORKER_SECRET'))) {
    return respond(401, { error: 'unauthorized' });
  }

  const dailyCap = parseDailyCap(Deno.env.get('RECIPE_POOL_IMAGE_DAILY_CAP'));
  if (dailyCap == null) return respond(200, { status: 'off' });

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceRoleKey) return respond(500, { error: 'pool_image_failed' });

  const client = createClient(supabaseUrl, serviceRoleKey) as unknown as WorkerClient;
  const model = Deno.env.get('ILLUSTRATION_MODEL')?.trim() || 'gpt-image-2.5-flare';
  const apiKey = Deno.env.get('OPENAI_API_KEY');

  const batch = runPoolImageBatch(client, { dailyCap }, {
    generate: (prompt) => generatePoolImage(prompt, { apiKey, model }),
    newId: () => crypto.randomUUID(),
  }).then(
    (result) => console.log('pool_image_batch', JSON.stringify(result)),
    () => console.error('pool_image_batch_failed'),
  );

  // Image calls take up to 90 seconds, longer than pg_net waits, so answer now and finish in the background.
  if (typeof EdgeRuntime !== 'undefined' && typeof EdgeRuntime.waitUntil === 'function') {
    void EdgeRuntime.waitUntil(batch);
    return respond(202, { status: 'accepted' });
  }
  await batch;
  return respond(200, { status: 'done' });
});
