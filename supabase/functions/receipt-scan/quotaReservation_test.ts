import { assertEquals, assertRejects } from 'jsr:@std/assert@1';

import { runMeteredWork } from '../_shared/quotaReservation.ts';
import { parseReceiptModelContent } from './receiptModel.ts';

Deno.test('non-JSON OpenAI content marks the scan failed and it still counts for the week', async () => {
  const weekStart = '2026-10-12T00:00:00.000Z';
  const scans = [
    { id: 'scan-1', status: 'pending', created_at: '2026-10-13T10:00:00.000Z' },
  ];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        choices: [{ message: { content: 'this is not json' } }],
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );

  try {
    await assertRejects(
      () =>
        runMeteredWork(
          async () => {
            const res = await fetch('https://api.openai.com/v1/chat/completions');
            const payload = await res.json();
            const content = payload?.choices?.[0]?.message?.content;
            if (typeof content !== 'string') throw new Error('Empty OpenAI response');
            parseReceiptModelContent(content);
            return { ok: true, value: content, patch: { item_count: 1 } };
          },
          async (status) => {
            scans[0].status = status;
          },
        ),
      Error,
      'OpenAI returned non-JSON content',
    );
  } finally {
    globalThis.fetch = originalFetch;
  }

  assertEquals(scans[0].status, 'failed');
  const usedThisWeek = scans.filter((row) => row.created_at >= weekStart).length;
  assertEquals(usedThisWeek, 1);
});
