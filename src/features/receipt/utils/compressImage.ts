import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { deleteAsync } from 'expo-file-system/legacy';

const MAX_EDGE_PX = 1280;
const JPEG_QUALITY = 0.7;

export type CompressedReceiptImage = {
  base64: string;
  mimeType: 'image/jpeg';
  width: number;
  height: number;
};

/**
 * Resize (max ~1280px on the long edge) and JPEG-compress before upload
 * to keep OpenAI vision cost and payload size down.
 * Temp manipulated file is deleted when possible; original picker URI is left alone.
 */
export async function compressReceiptImage(uri: string): Promise<CompressedReceiptImage> {
  const result = await manipulateAsync(
    uri,
    [{ resize: { width: MAX_EDGE_PX } }],
    { compress: JPEG_QUALITY, format: SaveFormat.JPEG, base64: true },
  );

  if (!result.base64) {
    throw new Error('Failed to encode receipt image');
  }

  if (result.uri && result.uri !== uri) {
    await deleteAsync(result.uri, { idempotent: true }).catch(() => undefined);
  }

  return {
    base64: result.base64,
    mimeType: 'image/jpeg',
    width: result.width,
    height: result.height,
  };
}
