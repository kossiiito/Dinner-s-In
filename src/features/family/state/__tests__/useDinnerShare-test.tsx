import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react-native';
import React from 'react';

import { useDinnerShare } from '@/features/family/state/useDinnerShare';

const mockFunctionsInvoke = jest.fn();
const mockProfileInsert = jest.fn<
  Promise<{ data: null; error: { code: string; message: string } | null }>,
  [unknown]
>(async () => ({ data: null, error: null }));

jest.mock('@/features/auth/hooks/useAuthSession', () => ({
  useAuthSession: () => ({
    userId: 'guest-1',
    isLoading: false,
  }),
}));

jest.mock('@/shared/api/supabase', () => ({
  getSupabaseConfigError: () => null,
  formatSupabaseNetworkError: (error: unknown) => (error instanceof Error ? error.message : String(error)),
  getSupabase: () => ({
    functions: {
      invoke: (...args: unknown[]) => mockFunctionsInvoke(...args),
    },
    from: () => {
      const builder = {
        select: () => builder,
        eq: () => builder,
        gt: () => builder,
        limit: () => builder,
        insert: (payload: unknown) => mockProfileInsert(payload),
        maybeSingle: () => Promise.resolve({ data: { share_id: 'share-1' }, error: null }),
      };
      return builder;
    },
  }),
}));

function shareEndedInvoke() {
  return Promise.resolve({
    data: {
      members: [{ user_id: 'host-1', email: 'host@example.com', diet_tags: [], allergens: ['peanuts'] }],
      profiles: [],
      merged: { allergens: ['peanuts'], diet_tags: [], dislikes: [], likes: [] },
    },
    error: {
      message: 'Edge Function returned a non-2xx status code',
      context: {
        status: 410,
        clone: () => ({
          json: async () => ({ error: 'share_ended' }),
        }),
      },
    },
  });
}

describe('useDinnerShare summary', () => {
  beforeEach(() => {
    mockFunctionsInvoke.mockReset();
    mockFunctionsInvoke.mockImplementation(shareEndedInvoke);
  });

  test('a 410 summary becomes null and does not retry', async () => {
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: 5, retryDelay: 0, gcTime: Infinity },
      },
    });
    const invalidateQueries = jest.spyOn(queryClient, 'invalidateQueries');

    const { result, unmount } = await renderHook(() => useDinnerShare(), {
      wrapper: ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>,
    });

    await waitFor(() => {
      expect(mockFunctionsInvoke).toHaveBeenCalledTimes(1);
      expect(result.current.isLoadingSummary).toBe(false);
      expect(result.current.summary).toBeNull();
      expect(result.current.summaryError).toBeNull();
    });

    expect(queryClient.getQueryData(['dinnerShareSummary', 'share-1'])).toBeNull();
    expect(queryClient.getQueryState(['dinnerShareSummary', 'share-1'])?.status).toBe('success');
    expect(queryClient.getQueryState(['dinnerShareSummary', 'share-1'])?.fetchFailureCount).toBe(0);
    expect(invalidateQueries).toHaveBeenCalledWith({
      queryKey: ['dinnerShareActive', 'guest-1'],
    });

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(mockFunctionsInvoke).toHaveBeenCalledTimes(1);
    unmount();
    queryClient.clear();
  });
});

describe('useDinnerShare attachProfile', () => {
  beforeEach(() => {
    mockProfileInsert.mockReset();
  });

  test('rejects privilege errors and treats a unique violation as already attached', async () => {
    mockProfileInsert.mockResolvedValueOnce({
      data: null,
      error: { code: '42501', message: 'duplicate key value violates unique constraint' },
    });

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const { result, unmount } = await renderHook(() => useDinnerShare(), {
      wrapper: ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>,
    });

    await expect(result.current.attachProfile('share-1', 'profile-1')).rejects.toThrow(
      'duplicate key value violates unique constraint',
    );

    mockProfileInsert.mockResolvedValueOnce({
      data: null,
      error: { code: '23505', message: 'unique violation' },
    });
    await expect(result.current.attachProfile('share-1', 'profile-1')).resolves.toBeUndefined();

    unmount();
    queryClient.clear();
  });
});
