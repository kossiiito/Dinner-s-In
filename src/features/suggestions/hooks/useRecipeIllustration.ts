import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import type { IllustrationPlanTier } from '@/features/suggestions/utils/illustrationQuota';
import { bg } from '@/shared/i18n/strings';
import {
  formatSupabaseNetworkError,
  getSupabase,
  getSupabaseConfigError,
  readEdgeFunctionErrorMessage,
} from '@/shared/api/supabase';

export type IllustrationSource = 'recipe' | 'favorite';

type RequestIllustrationInput = {
  recipeId: string;
  source: IllustrationSource;
};

function readTier(value: unknown): IllustrationPlanTier | null {
  return value === 'free' || value === 'premium' ? value : null;
}

function readFailure(data: unknown): { message: string; tier: IllustrationPlanTier | null } | null {
  if (!data || typeof data !== 'object') return null;
  const record = data as { error?: unknown; tier?: unknown };
  if (typeof record.error !== 'string' || !record.error.trim()) return null;
  return { message: record.error.trim(), tier: readTier(record.tier) };
}

async function readInvokeFailure(
  invokeError: unknown,
  data: unknown,
): Promise<{ message: string; tier: IllustrationPlanTier | null }> {
  const fromData = readFailure(data);
  if (fromData) return fromData;

  if (invokeError && typeof invokeError === 'object') {
    const context = (invokeError as { context?: { clone?: () => { json: () => Promise<unknown> }; json?: () => Promise<unknown> } }).context;
    if (context) {
      try {
        const body = typeof context.clone === 'function'
          ? await context.clone().json()
          : typeof context.json === 'function'
            ? await context.json()
            : null;
        const fromContext = readFailure(body);
        if (fromContext) return fromContext;
      } catch {
        // Body already consumed. Fall through to the shared reader.
      }
    }
  }

  return {
    message: await readEdgeFunctionErrorMessage(invokeError, data, 'illustration_failed'),
    tier: null,
  };
}

function illustrationErrorCopy(message: string, tier: IllustrationPlanTier | null): string {
  if (message === 'illustration_quota_exceeded') {
    return tier === 'premium' ? bg.suggestions.illustrationQuotaPremium : bg.suggestions.illustrationQuotaFree;
  }
  if (message === 'illustration_in_progress') return bg.suggestions.illustrationInProgress;
  if (message === 'timeout' || message === 'TIMEOUT') return bg.suggestions.illustrationTimeout;
  if (message === 'Sign in required' || message === 'unauthorized') return bg.suggestions.signIn;
  if (
    message.startsWith('Cannot reach Supabase') ||
    message.startsWith('Supabase is not configured') ||
    message.startsWith('EXPO_PUBLIC_')
  ) {
    return message;
  }
  return bg.suggestions.illustrationFailed;
}

export function useRecipeIllustration(
  recipeId: string | undefined,
  savedUrl: string | undefined,
  onSaved?: (url: string) => void,
  onQuotaExceeded?: (tier: IllustrationPlanTier) => void,
) {
  const queryClient = useQueryClient();
  const [url, setUrl] = useState(savedUrl);
  const [error, setError] = useState<string | null>(null);
  const onSavedRef = useRef(onSaved);
  const onQuotaExceededRef = useRef(onQuotaExceeded);
  const recipeIdRef = useRef(recipeId);
  onSavedRef.current = onSaved;
  onQuotaExceededRef.current = onQuotaExceeded;
  recipeIdRef.current = recipeId;

  useEffect(() => {
    setUrl(savedUrl);
    setError(null);
  }, [recipeId, savedUrl]);

  const mutation = useMutation({
    mutationFn: async (input: RequestIllustrationInput): Promise<string> => {
      const configError = getSupabaseConfigError();
      if (configError) throw new Error(configError);

      const sb = getSupabase();
      const {
        data: { session },
      } = await sb.auth.getSession();
      if (!session?.access_token) throw new Error('Sign in required');

      const { data, error: invokeError } = await sb.functions.invoke('recipe-illustration', {
        body: { recipe_id: input.recipeId, source: input.source },
      });
      if (invokeError) {
        const failure = await readInvokeFailure(invokeError, data);
        throw Object.assign(new Error(failure.message), { tier: failure.tier });
      }
      const failed = readFailure(data);
      if (failed) throw Object.assign(new Error(failed.message), { tier: failed.tier });

      const nextUrl = data && typeof data === 'object' ? (data as { illustration_url?: unknown }).illustration_url : null;
      if (typeof nextUrl !== 'string' || !nextUrl.trim()) throw new Error('illustration_failed');
      return nextUrl.trim();
    },
    onSuccess: (nextUrl, input) => {
      // The picture can finish after the screen has moved to another recipe.
      if (input.recipeId !== recipeIdRef.current) return;
      setUrl(nextUrl);
      setError(null);
      onSavedRef.current?.(nextUrl);
      void queryClient.invalidateQueries({ queryKey: ['illustration-quota'] });
    },
    onError: (requestError: Error & { tier?: IllustrationPlanTier | null }, input) => {
      if (input.recipeId !== recipeIdRef.current) return;
      const message = formatSupabaseNetworkError(requestError);
      const tier = requestError.tier ?? null;
      if (message === 'illustration_quota_exceeded' || message === 'illustration_in_progress') {
        void queryClient.invalidateQueries({ queryKey: ['illustration-quota'] });
      }
      if (message === 'illustration_quota_exceeded') {
        onQuotaExceededRef.current?.(tier === 'premium' ? 'premium' : 'free');
      }
      setError(illustrationErrorCopy(message, tier));
    },
  });

  const pendingForThisRecipe = mutation.isPending && mutation.variables?.recipeId === recipeId;

  return {
    url,
    error,
    loading: pendingForThisRecipe,
    request(source: IllustrationSource) {
      if (!recipeId || url || pendingForThisRecipe) return;
      setError(null);
      mutation.mutate({ recipeId, source });
    },
  };
}
