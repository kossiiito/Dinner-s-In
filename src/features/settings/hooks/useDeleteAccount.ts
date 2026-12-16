import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';

import { hasAppleIdentity } from '@/features/auth/accountSignInMethods';
import { requestAppleRevokeToken } from '@/features/auth/appleReauth';
import { useAuthSession } from '@/features/auth/hooks/useAuthSession';
import {
  formatSupabaseNetworkError,
  getSupabase,
  getSupabaseConfigError,
} from '@/shared/api/supabase';
import { bg } from '@/shared/i18n/strings';
import { showAppDialog } from '@/shared/ui/dialog/showAppDialog';

type DeleteAccountResponse = {
  success?: boolean;
  error?: string;
  deleted?: Record<string, number>;
  apple_revoked?: boolean;
};

/**
 * The edge function takes the account to delete from the verified JWT, so the
 * client never sends a user id — there is nothing here to tamper with.
 */
async function invokeDeleteAccount(appleToken?: string): Promise<{ appleRevoked: boolean }> {
  const configError = getSupabaseConfigError();
  if (configError) throw new Error(configError);

  const sb = getSupabase();
  const { data, error } = await sb.functions.invoke<DeleteAccountResponse>('delete-account', {
    body: appleToken ? { apple_refresh_token: appleToken } : {},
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
  return { appleRevoked: data.apple_revoked === true };
}

export function useDeleteAccount() {
  const { user, userId, signOut } = useAuthSession();
  const queryClient = useQueryClient();
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Apple could not be asked: the next confirmation deletes without revoking. */
  const [appleUnavailable, setAppleUnavailable] = useState(false);
  const inFlight = useRef(false);
  const hasApple = hasAppleIdentity(user);

  const deleteAccount = useCallback(async (): Promise<boolean> => {
    if (!userId) {
      setError(bg.settings.deleteSignedOutOnly);
      return false;
    }
    // State updates too late to stop a second tap.
    if (inFlight.current) return false;
    inFlight.current = true;

    setIsDeleting(true);
    setError(null);
    try {
      let appleToken: string | undefined;
      if (hasApple && !appleUnavailable) {
        const reauth = await requestAppleRevokeToken(userId);
        if (reauth.status === 'other_account') {
          setError(bg.settings.deleteAppleOtherAccount);
          return false;
        }
        if (reauth.status === 'unavailable') {
          setAppleUnavailable(true);
          return false;
        }
        appleToken = reauth.token;
      }

      const { appleRevoked } = await invokeDeleteAccount(appleToken);
      // The dialog host sits outside the navigator, so this survives the sign-out.
      if (hasApple && !appleRevoked) {
        showAppDialog({
          title: bg.settings.appleStillConnectedTitle,
          message: `${bg.settings.appleStillConnected} ${bg.settings.appleRevokeSteps}`,
        });
      }
      // Only after the server confirms: drop every cached row of the now
      // deleted account, then sign out so the app returns to the auth screen.
      queryClient.clear();
      await signOut();
      return true;
    } catch (e) {
      setError(formatSupabaseNetworkError(e));
      return false;
    } finally {
      inFlight.current = false;
      setIsDeleting(false);
    }
  }, [appleUnavailable, hasApple, queryClient, signOut, userId]);

  const clearError = useCallback(() => {
    setError(null);
    setAppleUnavailable(false);
  }, []);

  return { deleteAccount, isDeleting, error, hasApple, appleUnavailable, clearError };
}
