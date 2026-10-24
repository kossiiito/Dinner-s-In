import { notifyManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import React from 'react';

import { useRecipeIllustration } from '@/features/suggestions/hooks/useRecipeIllustration';
import { bg } from '@/shared/i18n/strings';
import { functionsInvoke, supabaseAuth } from '@/test/mocks/supabase';

jest.mock('@/shared/api/supabase', () => {
  const actual = jest.requireActual<typeof import('@/shared/api/supabase')>('@/shared/api/supabase');
  return {
    ...actual,
    getSupabaseConfigError: () => null,
    formatSupabaseNetworkError: (error: unknown) => (error instanceof Error ? error.message : String(error)),
  };
});

function createWrapper() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

beforeAll(() => {
  notifyManager.setScheduler((callback) => {
    callback();
  });
});

describe('useRecipeIllustration', () => {
  beforeEach(() => {
    supabaseAuth.getSession.mockResolvedValue({
      data: { session: { access_token: 'test-token' } },
      error: null,
    });
  });

  test('asks the illustration function once and keeps the returned url', async () => {
    functionsInvoke.mockResolvedValue({
      data: { illustration_url: 'https://example.com/plate.jpg' },
      error: null,
    });
    const onSaved = jest.fn();
    const { result } = await renderHook(() => useRecipeIllustration('recipe-1', undefined, onSaved), {
      wrapper: createWrapper(),
    });

    await act(async () => {
      result.current.request('recipe');
    });

    await waitFor(() => {
      expect(result.current.url).toBe('https://example.com/plate.jpg');
    });
    expect(functionsInvoke).toHaveBeenCalledWith('recipe-illustration', {
      body: { recipe_id: 'recipe-1', source: 'recipe' },
    });
    expect(onSaved).toHaveBeenCalledWith('https://example.com/plate.jpg');

    await act(async () => {
      result.current.request('recipe');
    });
    expect(functionsInvoke).toHaveBeenCalledTimes(1);
  });

  test('does not call the function when the recipe already has an illustration', async () => {
    const { result } = await renderHook(
      () => useRecipeIllustration('recipe-1', 'https://example.com/saved.jpg'),
      { wrapper: createWrapper() },
    );

    await act(async () => {
      result.current.request('favorite');
    });

    expect(result.current.url).toBe('https://example.com/saved.jpg');
    expect(functionsInvoke).not.toHaveBeenCalled();
  });

  test('maps a free picture limit to the monthly message', async () => {
    functionsInvoke.mockResolvedValue({
      data: { error: 'illustration_quota_exceeded', tier: 'free', monthly: 4, limit: 4 },
      error: { message: 'illustration_quota_exceeded' },
    });
    const onQuotaExceeded = jest.fn();
    const { result } = await renderHook(
      () => useRecipeIllustration('recipe-1', undefined, undefined, onQuotaExceeded),
      { wrapper: createWrapper() },
    );

    await act(async () => {
      result.current.request('recipe');
    });

    await waitFor(() => {
      expect(result.current.error).toBe(bg.suggestions.illustrationQuotaFree);
    });
    expect(onQuotaExceeded).toHaveBeenCalledWith('free');
    expect(result.current.url).toBeUndefined();
  });

  test('maps a premium picture limit without asking for an upgrade tier', async () => {
    functionsInvoke.mockResolvedValue({
      data: { error: 'illustration_quota_exceeded', tier: 'premium', monthly: 30, limit: 30 },
      error: { message: 'illustration_quota_exceeded' },
    });
    const onQuotaExceeded = jest.fn();
    const { result } = await renderHook(
      () => useRecipeIllustration('recipe-1', undefined, undefined, onQuotaExceeded),
      { wrapper: createWrapper() },
    );

    await act(async () => {
      result.current.request('favorite');
    });

    await waitFor(() => {
      expect(result.current.error).toBe(bg.suggestions.illustrationQuotaPremium);
    });
    expect(onQuotaExceeded).toHaveBeenCalledWith('premium');
  });

  test('ignores a picture that arrives after the recipe changed', async () => {
    let resolveFirst: (value: { data: { illustration_url: string }; error: null }) => void = () => {};
    const firstPicture = new Promise<{ data: { illustration_url: string }; error: null }>((resolve) => {
      resolveFirst = resolve;
    });
    functionsInvoke.mockImplementation(() => firstPicture);
    const onSaved = jest.fn();
    const { result, rerender } = await renderHook(
      ({ recipeId, savedUrl }: { recipeId: string; savedUrl?: string }) =>
        useRecipeIllustration(recipeId, savedUrl, onSaved),
      { wrapper: createWrapper(), initialProps: { recipeId: 'recipe-1' } },
    );

    await act(async () => {
      result.current.request('recipe');
    });
    expect(result.current.loading).toBe(true);

    await act(async () => {
      rerender({ recipeId: 'recipe-2' });
    });
    expect(result.current.loading).toBe(false);
    expect(result.current.url).toBeUndefined();
    expect(result.current.error).toBeNull();

    await act(async () => {
      resolveFirst({
        data: { illustration_url: 'https://example.com/old.jpg' },
        error: null,
      });
      await firstPicture;
    });

    expect(result.current.url).toBeUndefined();
    expect(onSaved).not.toHaveBeenCalled();

    functionsInvoke.mockResolvedValue({
      data: { illustration_url: 'https://example.com/new.jpg' },
      error: null,
    });
    await act(async () => {
      result.current.request('recipe');
    });

    await waitFor(() => {
      expect(result.current.url).toBe('https://example.com/new.jpg');
    });
    expect(functionsInvoke).toHaveBeenLastCalledWith('recipe-illustration', {
      body: { recipe_id: 'recipe-2', source: 'recipe' },
    });
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(onSaved).toHaveBeenCalledWith('https://example.com/new.jpg');
  });

  test('says when a picture is already being created', async () => {
    functionsInvoke.mockResolvedValue({
      data: { error: 'illustration_in_progress' },
      error: { message: 'illustration_in_progress' },
    });
    const onQuotaExceeded = jest.fn();
    const { result } = await renderHook(
      () => useRecipeIllustration('recipe-1', undefined, undefined, onQuotaExceeded),
      { wrapper: createWrapper() },
    );

    await act(async () => {
      result.current.request('recipe');
    });

    await waitFor(() => {
      expect(result.current.error).toBe(bg.suggestions.illustrationInProgress);
    });
    expect(onQuotaExceeded).not.toHaveBeenCalled();
  });
});
