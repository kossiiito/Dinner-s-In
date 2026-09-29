import { useMutation } from '@tanstack/react-query';

import type { ReceiptScanPreview } from '@/features/receipt/types';
import { classifyNonCookingBeverage } from '@/features/receipt/utils/nonCookingBeverages';
import {
  formatSupabaseNetworkError,
  getSupabase,
  getSupabaseConfigError,
} from '@/shared/api/supabase';

async function extractEdgeFunctionError(error: unknown, data: unknown): Promise<string> {
  if (data && typeof data === 'object' && 'error' in data && data.error) {
    return String(data.error);
  }

  if (error && typeof error === 'object') {
    const fnError = error as { message?: string; context?: Response };
    if (fnError.context instanceof Response) {
      try {
        const body = (await fnError.context.clone().json()) as { error?: string };
        if (body.error) return body.error;
      } catch {
        // ignore
      }
    }
    if (fnError.message) return fnError.message;
  }

  return 'Failed to scan receipt';
}

function isValidPreview(data: unknown): data is ReceiptScanPreview {
  if (!data || typeof data !== 'object') return false;
  const p = data as ReceiptScanPreview;
  return Array.isArray(p.items) && p.items.length > 0 && typeof p.disclaimer === 'string';
}

type ScanInput = {
  imageBase64: string;
  mimeType: string;
};

export function useReceiptScan() {
  return useMutation({
    mutationFn: async (input: ScanInput): Promise<ReceiptScanPreview> => {
      const configError = getSupabaseConfigError();
      if (configError) throw new Error(configError);

      const sb = getSupabase();
      let session;
      try {
        const result = await sb.auth.getSession();
        session = result.data.session;
      } catch (error) {
        throw new Error(formatSupabaseNetworkError(error));
      }
      if (!session?.access_token) {
        throw new Error('Sign in required');
      }

      try {
        const { data, error } = await sb.functions.invoke('receipt-scan', {
          body: {
            image_base64: input.imageBase64,
            mime_type: input.mimeType,
          },
        });

        if (error) {
          throw new Error(await extractEdgeFunctionError(error, data));
        }

        if (data && typeof data === 'object' && 'error' in data && data.error) {
          throw new Error(String(data.error));
        }

        if (!isValidPreview(data)) {
          throw new Error('Invalid scan response');
        }

        return {
          ...data,
          items: data.items.map((item) => {
            const classified = classifyNonCookingBeverage(item.name, item.category);
            const skipped = item.skipped === true || classified.skipped;
            return {
              ...item,
              skipped,
              skip_reason: skipped ? (item.skip_reason ?? classified.reason) : null,
            };
          }),
        };
      } catch (error) {
        throw new Error(formatSupabaseNetworkError(error));
      }
    },
  });
}
