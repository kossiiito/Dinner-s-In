export type ViewState = 'loading' | 'error' | 'empty' | 'data';

type Input = { isLoading: boolean; error: unknown; hasData: boolean };

// Cached data stays on screen through refetches and failures. A failed load is
// never reported as empty, which would claim there is nothing to show.
export function resolveViewState({ isLoading, error, hasData }: Input): ViewState {
  if (hasData) return 'data';
  if (isLoading) return 'loading';
  return error ? 'error' : 'empty';
}

const OFFLINE = /network request failed|failed to fetch|cannot reach supabase/i;

export function isOfflineError(error: unknown): boolean {
  const message =
    typeof error === 'string' ? error : (error as { message?: unknown } | null | undefined)?.message;
  return typeof message === 'string' && OFFLINE.test(message);
}
