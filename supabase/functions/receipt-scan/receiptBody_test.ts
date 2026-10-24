import { assertEquals } from 'jsr:@std/assert@1';

import { base64TooLarge, readCappedBytes } from './receiptBody.ts';

Deno.test('content-length of exactly 12000000 still reads the body', async () => {
  let reads = 0;
  const result = await readCappedBytes('12000000', async () => {
    reads += 1;
    return undefined;
  });
  assertEquals(reads, 1);
  assertEquals(result.ok, true);
});

Deno.test('content-length over 12000000 rejects before the body is read', async () => {
  let reads = 0;
  const result = await readCappedBytes('12000001', async () => {
    reads += 1;
    return new TextEncoder().encode('{');
  });
  assertEquals(result, { ok: false, status: 413 });
  assertEquals(reads, 0);
});

Deno.test('a body under the cap reaches the base64 length check', async () => {
  const payload = JSON.stringify({ image_base64: 'short', mime_type: 'image/jpeg' });
  const encoded = new TextEncoder().encode(payload);
  let pending: Uint8Array | undefined = encoded;
  const result = await readCappedBytes(String(encoded.byteLength), async () => {
    const chunk = pending;
    pending = undefined;
    return chunk;
  });
  if (!result.ok) throw new Error('expected the body');
  const body = JSON.parse(new TextDecoder().decode(result.bytes)) as { image_base64?: unknown };
  const fileBase64 = typeof body.image_base64 === 'string' ? body.image_base64 : '';
  assertEquals(fileBase64, 'short');
  assertEquals(base64TooLarge(fileBase64), false);
});

Deno.test('a chunk past the cap is not returned for parsing', async () => {
  let reads = 0;
  const result = await readCappedBytes(
    null,
    async () => {
      reads += 1;
      return new Uint8Array([1, 2, 3, 4, 5]);
    },
    4,
  );
  assertEquals(result.ok, false);
  assertEquals(reads, 1);
});
