import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { getSupabase } from '@/shared/api/supabase';

export type AnalyticsConsentState = {
  /** undefined until this account's choice has loaded; treat as off. */
  consent: boolean | undefined;
  loadFailed: boolean;
  setConsent: (next: boolean) => void;
  isSaving: boolean;
  saveFailed: boolean;
};

export function analyticsConsentQueryKey(userId: string | undefined) {
  return ['analyticsConsent', userId] as const;
}

/**
 * Product-analytics opt-in, stored per account on `profiles.analytics_opt_in`
 * (off by default). Never cached on the device, so it cannot carry over to the
 * next account; track_events checks the same column on the server.
 */
export function useAnalyticsConsent(userId: string | undefined): AnalyticsConsentState {
  const qc = useQueryClient();
  const key = analyticsConsentQueryKey(userId);

  const query = useQuery({
    queryKey: key,
    enabled: Boolean(userId),
    queryFn: async (): Promise<boolean> => {
      const { data, error } = await getSupabase()
        .from('profiles')
        .select('analytics_opt_in')
        .eq('id', userId as string)
        .maybeSingle<{ analytics_opt_in: boolean }>();
      if (error) throw new Error('analytics_consent_load_failed');
      return data?.analytics_opt_in === true;
    },
  });

  const mutation = useMutation({
    mutationFn: async (next: boolean): Promise<boolean> => {
      if (!userId) throw new Error('Sign in required');
      const { error } = await getSupabase().from('profiles').update({ analytics_opt_in: next }).eq('id', userId);
      if (error) throw new Error('analytics_consent_save_failed');
      return next;
    },
    onMutate: (next: boolean) => {
      const previous = qc.getQueryData<boolean>(key);
      qc.setQueryData<boolean>(key, next);
      return { previous };
    },
    onError: (_error, _next, context) => {
      qc.setQueryData<boolean | undefined>(key, context?.previous);
    },
  });

  return {
    consent: userId ? query.data : undefined,
    loadFailed: query.isError,
    setConsent: (next: boolean) => mutation.mutate(next),
    isSaving: mutation.isPending,
    saveFailed: mutation.isError,
  };
}
