import { assertEquals, assertRejects } from 'jsr:@std/assert@1';

import { parseReservation, runMeteredWork } from '../_shared/quotaReservation.ts';

type MeterRow = {
  id: string;
  status: string;
  created_at: string;
};

function countSince(rows: MeterRow[], since: string): number {
  return rows.filter((row) => row.created_at >= since).length;
}

Deno.test('a thrown fetch finalizes the reservation as failed and the next count includes it', async () => {
  const since = '2026-10-13T00:00:00.000Z';
  const rows: MeterRow[] = [
    { id: 'gen-1', status: 'pending', created_at: '2026-10-13T10:00:00.000Z' },
  ];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = () => Promise.reject(new Error('openai down'));
  try {
    await assertRejects(
      () =>
        runMeteredWork(
          async () => {
            await fetch('https://api.openai.com/v1/chat/completions');
            return { ok: true, value: 'recipe' };
          },
          async (status, patch) => {
            const row = rows.find((item) => item.id === 'gen-1');
            if (!row) throw new Error('missing reservation');
            row.status = status;
            Object.assign(row, patch);
          },
        ),
      Error,
      'openai down',
    );
  } finally {
    globalThis.fetch = originalFetch;
  }

  assertEquals(rows[0].status, 'failed');
  assertEquals(countSince(rows, since), 1);
});

Deno.test('parseReservation keeps an in-progress repeat distinct from a new reservation', () => {
  assertEquals(parseReservation({ outcome: 'in_progress', id: 'gen-1' }), {
    outcome: 'in_progress',
    id: 'gen-1',
  });
});
