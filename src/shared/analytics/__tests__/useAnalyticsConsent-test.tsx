import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import React from 'react';

import { useAnalyticsConsent } from '@/shared/analytics/useAnalyticsConsent';

type Row = { analytics_opt_in: boolean } | null;

const mockFrom = jest.fn();
const mockEq = jest.fn();
const mockUpdate = jest.fn();
let mockRow: Row;
let mockUpdateError: { message: string } | null;

jest.mock('@/shared/api/supabase', () => ({
  getSupabase: () => ({
    from: (table: string) => {
      mockFrom(table);
      const builder = {
        select: () => builder,
        update: (patch: unknown) => {
          mockUpdate(patch);
          return builder;
        },
        eq: (column: string, value: string) => {
          mockEq(column, value);
          return Object.assign(Promise.resolve({ error: mockUpdateError }), builder);
        },
        maybeSingle: () => Promise.resolve({ data: mockRow, error: null }),
      };
      return builder;
    },
  }),
}));

function createWrapper() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

describe('useAnalyticsConsent', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRow = { analytics_opt_in: false };
    mockUpdateError = null;
  });

  test('reads nothing without a signed-in user', async () => {
    const { result } = await renderHook(() => useAnalyticsConsent(undefined), { wrapper: createWrapper() });
    expect(result.current.consent).toBeUndefined();
    expect(mockFrom).not.toHaveBeenCalled();
  });

  test("reads the account's opt-in from its profile", async () => {
    mockRow = { analytics_opt_in: true };
    const { result } = await renderHook(() => useAnalyticsConsent('user-a'), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.consent).toBe(true));
    expect(mockFrom).toHaveBeenCalledWith('profiles');
    expect(mockEq).toHaveBeenCalledWith('id', 'user-a');
  });

  test('treats a missing profile row as not opted in', async () => {
    mockRow = null;
    const { result } = await renderHook(() => useAnalyticsConsent('user-a'), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.consent).toBe(false));
  });

  test("saves the choice on this account's profile", async () => {
    const { result } = await renderHook(() => useAnalyticsConsent('user-a'), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.consent).toBe(false));
    await act(async () => result.current.setConsent(true));
    await waitFor(() => expect(result.current.consent).toBe(true));
    expect(mockUpdate).toHaveBeenCalledWith({ analytics_opt_in: true });
    expect(mockEq).toHaveBeenLastCalledWith('id', 'user-a');
    expect(result.current.saveFailed).toBe(false);
  });

  test('restores the previous value when saving fails', async () => {
    mockUpdateError = { message: 'offline' };
    const { result } = await renderHook(() => useAnalyticsConsent('user-a'), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.consent).toBe(false));
    await act(async () => result.current.setConsent(true));
    await waitFor(() => expect(result.current.saveFailed).toBe(true));
    expect(result.current.consent).toBe(false);
  });
});
