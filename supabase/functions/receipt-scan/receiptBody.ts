export const MAX_RECEIPT_BODY_BYTES = 12_000_000;

export type ByteReader = () => Promise<Uint8Array | undefined>;

export type ReceiptBodyBytes =
  | { ok: false; status: 413 }
  | { ok: true; bytes: Uint8Array };

export function declaredBodyTooLarge(contentLength: string | null, maxBytes = MAX_RECEIPT_BODY_BYTES): boolean {
  if (contentLength === null) return false;
  const size = Number(contentLength);
  return Number.isFinite(size) && size > maxBytes;
}

/**
 * Content-Length over the cap returns before `read` runs.
 * Without a usable length, bytes are accumulated only until the cap.
 */
export async function readCappedBytes(
  contentLength: string | null,
  read: ByteReader,
  maxBytes = MAX_RECEIPT_BODY_BYTES,
): Promise<ReceiptBodyBytes> {
  if (declaredBodyTooLarge(contentLength, maxBytes)) return { ok: false, status: 413 };
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const chunk = await read();
    if (!chunk) break;
    if (chunk.byteLength === 0) continue;
    if (total + chunk.byteLength > maxBytes) return { ok: false, status: 413 };
    chunks.push(chunk);
    total += chunk.byteLength;
  }
  if (chunks.length === 1) return { ok: true, bytes: chunks[0] };
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, bytes };
}

export function base64TooLarge(fileBase64: string, maxLength = MAX_RECEIPT_BODY_BYTES): boolean {
  return fileBase64.length > maxLength;
}

/** Starts the body stream on the first read, so a rejected Content-Length never opens it. */
export function readerFromRequest(req: Request): ByteReader {
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  return async () => {
    if (!reader) {
      if (!req.body) return undefined;
      reader = req.body.getReader();
    }
    const { done, value } = await reader.read();
    return done ? undefined : value;
  };
}
