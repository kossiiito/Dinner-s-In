import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';

import { useAuthSession } from '@/features/auth/hooks/useAuthSession';
import {
  formatSupabaseNetworkError,
  getSupabase,
  getSupabaseConfigError,
} from '@/shared/api/supabase';
import { bg } from '@/shared/i18n/strings';

type DeleteAccountResponse = {
  success?: boolean;
  error?: string;
  deleted?: Record<string, number>;
};

/**
 * The edge function takes the account to delete from the verified JWT, so the
 * client never sends a user id — there is nothing here to tamper with.
 */
async function invokeDeleteAccount(): Promise<void> {
  const configError = getSupabaseConfigError();
  if (configError) throw new Error(configError);

  const sb = getSupabase();
  const { data, error } = await sb.functions.invoke<DeleteAccountResponse>('delete-account', {
    body: {},
  });

  if (error) {
    const fnError = error as { message?: string; context?: Response };
    if (fnError.context instanceof Response) {
      try {
        const parsed = (await fnError.context.clone().json()) as DeleteAccountResponse;
        if (parsed.error) throw new Error(parsed.error);
      } catch {
        // Non-JSON body — fall back to the generic message below.
      }
    }
    throw new Error(fnError.message ?? bg.settings.deleteFailed);
  }

  if (data?.error) throw new Error(String(data.error));
  if (!data?.success) throw new Error(bg.settings.deleteFailed);
}

export function useDeleteAccount() {
  const { userId, signOut } = useAuthSession();
  const queryClient = useQueryClient();
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const deleteAccount = useCallback(async (): Promise<boolean> => {
    if (!userId) {
      setError(bg.settings.deleteSignedOutOnly);
      return false;
    }

    setIsDeleting(true);
    setError(null);
    try {
      await invokeDeleteAccount();
      // Only after the server confirms: drop every cached row of the now
      // deleted account, then sign out so the app returns to the auth screen.
      queryClient.clear();
      await signOut();
      return true;
    } catch (e) {
      setError(formatSupabaseNetworkError(e));
      return false;
    } finally {
      setIsDeleting(false);
    }
  }, [queryClient, signOut, userId]);

  return { deleteAccount, isDeleting, error, clearError: () => setError(null) };
}
