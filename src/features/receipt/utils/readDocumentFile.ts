const MAX_PDF_BYTES = 8 * 1024 * 1024;

export type DocumentFilePayload = {
  base64: string;
  mimeType: 'application/pdf';
};

/**
 * Reads a picked PDF file into a base64 payload for the receipt-scan edge function.
 * No manipulation/compression is applied — PDFs are sent as-is (OpenAI extracts
 * text + page images server-side).
 *
 * Uses a dynamic import for expo-file-system's `File` API as defense-in-depth: if the
 * native module were ever missing from a build, this throws a catchable error instead
 * of crashing the app at bundle-load time (the caller already wraps this in try/catch).
 */
export async function readPdfAsBase64(uri: string): Promise<DocumentFilePayload> {
  let fileSystem: typeof import('expo-file-system');
  try {
    fileSystem = await import('expo-file-system');
  } catch {
    throw new Error('File reading is unavailable in this app build. Please update the app.');
  }

  const file = new fileSystem.File(uri);

  if (file.size > MAX_PDF_BYTES) {
    throw new Error('PDF is too large. Please choose a file under 8MB.');
  }

  const base64 = await file.base64();
  if (!base64) {
    throw new Error('Failed to read PDF file');
  }

  return { base64, mimeType: 'application/pdf' };
}
