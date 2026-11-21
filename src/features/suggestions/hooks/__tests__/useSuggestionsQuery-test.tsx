import { notifyManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react-native';
import React from 'react';

import {
  parseMealGenerationResult,
  parsePoolServeResult,
  toApiPantryMode,
  useGenerateSuggestion,
  useServePoolRecipe,
} from '@/features/suggestions/hooks/useSuggestionsQuery';
import { sampleMealRecipe } from '@/test/fixtures/mealRecipe';
import { useOnboardingStore } from '@/shared/storage/onboardingStore';
import { functionsInvoke, supabaseAuth } from '@/test/mocks/supabase';

jest.mock('expo-crypto', () => ({
  randomUUID: () => 'idem-key-1',
}));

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
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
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

describe('toApiPantryMode', () => {
  test('maps use-soon onto the mainly-pantry API mode', () => {
    expect(toApiPantryMode('use_soon')).toBe('mainly_pantry');
    expect(toApiPantryMode('shopping_trip')).toBe('shopping_trip');
  });
});

describe('parseMealGenerationResult', () => {
  test('treats a flat cached recipe as success', () => {
    expect(parseMealGenerationResult(sampleMealRecipe)).toEqual({
      ...sampleMealRecipe,
      status: 'success',
      poolEnabled: false,
    });
  });

  test('keeps an insufficient pantry response instead of throwing', () => {
    expect(
      parseMealGenerationResult({
        status: 'insufficient_ingredients',
        message: 'Not enough food.',
        recommended_staples: ['eggs', 'rice'],
      }),
    ).toEqual({
      status: 'insufficient_ingredients',
      message: 'Not enough food.',
      recommended_staples: ['eggs', 'rice'],
    });
  });
});

describe('useGenerateSuggestion', () => {
  beforeEach(() => {
    useOnboardingStore.setState({ preferencesLoadFailed: false });
  });

  test('rejects before invoking the function when preferences failed to load', async () => {
    useOnboardingStore.setState({ preferencesLoadFailed: true });
    supabaseAuth.getSession.mockResolvedValue({
      data: { session: { access_token: 'test-token' } },
      error: null,
    });
    const { result } = await renderHook(() => useGenerateSuggestion(), { wrapper: createWrapper() });

    await act(async () => {
      await expect(result.current.mutateAsync({ ingredients: ['eggs'], pantryMode: 'pantry_only' })).rejects.toThrow(
        'PREFERENCES_UNAVAILABLE',
      );
    });
    expect(functionsInvoke).not.toHaveBeenCalled();
  });

  test('requires a session before calling the edge function', async () => {
    const { result } = await renderHook(() => useGenerateSuggestion(), { wrapper: createWrapper() });

    await act(async () => {
      await expect(result.current.mutateAsync({ ingredients: ['eggs'], pantryMode: 'pantry_only' })).rejects.toThrow(
        'Sign in required',
      );
    });
    expect(functionsInvoke).not.toHaveBeenCalled();
  });

  test('sends pantry mode and returns the mocked recipe without calling OpenAI', async () => {
    supabaseAuth.getSession.mockResolvedValue({
      data: { session: { access_token: 'test-token' } },
      error: null,
    });
    const fetchSpy = jest.spyOn(global, 'fetch');
    const { result } = await renderHook(() => useGenerateSuggestion(), { wrapper: createWrapper() });

    let recipe: Awaited<ReturnType<typeof result.current.mutateAsync>> | undefined;
    await act(async () => {
      recipe = await result.current.mutateAsync({
        ingredients: ['eggs', 'tomato'],
        pantryMode: 'use_soon',
        servings: 2,
      });
    });

    expect(recipe).toEqual({ ...sampleMealRecipe, status: 'success', poolEnabled: false });
    expect(functionsInvoke).toHaveBeenCalledWith(
      'ai-meal-proxy',
      expect.objectContaining({
        headers: { 'x-idempotency-key': 'idem-key-1' },
        body: expect.objectContaining({
          ingredients: ['eggs', 'tomato'],
          pantry_mode: 'mainly_pantry',
          use_soon_only: true,
          servings: 2,
        }),
      }),
    );
    const aiOptions = functionsInvoke.mock.calls[0]?.[1];
    expect(aiOptions?.body?.source).toBeUndefined();
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  test('surfaces a quota error from the mocked edge function', async () => {
    supabaseAuth.getSession.mockResolvedValue({
      data: { session: { access_token: 'test-token' } },
      error: null,
    });
    functionsInvoke.mockResolvedValueOnce({ data: { error: 'Daily limit reached' }, error: null });
    const { result } = await renderHook(() => useGenerateSuggestion(), { wrapper: createWrapper() });

    await act(async () => {
      await expect(result.current.mutateAsync({ ingredients: ['eggs'], pantryMode: 'pantry_only' })).rejects.toThrow(
        'Daily limit reached',
      );
    });
  });

  test('recognizes GENERATION_IN_PROGRESS as an error code', async () => {
    supabaseAuth.getSession.mockResolvedValue({
      data: { session: { access_token: 'test-token' } },
      error: null,
    });
    functionsInvoke.mockResolvedValueOnce({
      data: { error: 'generation is still running', code: 'GENERATION_IN_PROGRESS' },
      error: null,
    });
    const { result } = await renderHook(() => useGenerateSuggestion(), { wrapper: createWrapper() });

    await act(async () => {
      await expect(result.current.mutateAsync({ ingredients: ['eggs'], pantryMode: 'pantry_only' })).rejects.toThrow(
        'GENERATION_IN_PROGRESS',
      );
    });
  });

  test('reads a quota code when the function response is not a Response instance', async () => {
    supabaseAuth.getSession.mockResolvedValue({
      data: { session: { access_token: 'test-token' } },
      error: null,
    });
    functionsInvoke.mockResolvedValueOnce({
      data: null,
      error: {
        message: 'Edge Function returned a non-2xx status code',
        context: {
          clone() {
            throw new Error('clone is not implemented');
          },
          json: async () => ({ error: 'daily_quota_exceeded', tier: 'free', daily: 5, limit: 5 }),
        },
      },
    });
    const { result } = await renderHook(() => useGenerateSuggestion(), { wrapper: createWrapper() });

    await act(async () => {
      await expect(result.current.mutateAsync({ ingredients: ['eggs'], pantryMode: 'pantry_only' })).rejects.toThrow(
        'daily_quota_exceeded',
      );
    });
  });

  test('keeps poolEnabled on a successful meal without switching the request to the pool', async () => {
    supabaseAuth.getSession.mockResolvedValue({
      data: { session: { access_token: 'test-token' } },
      error: null,
    });
    functionsInvoke.mockResolvedValueOnce({
      data: { ...sampleMealRecipe, status: 'success', poolEnabled: true },
      error: null,
    });
    const { result } = await renderHook(() => useGenerateSuggestion(), { wrapper: createWrapper() });

    let recipe: Awaited<ReturnType<typeof result.current.mutateAsync>> | undefined;
    await act(async () => {
      recipe = await result.current.mutateAsync({ ingredients: ['eggs'], pantryMode: 'mainly_pantry' });
    });

    expect(recipe?.status).toBe('success');
    if (recipe?.status === 'success') expect(recipe.poolEnabled).toBe(true);
    const body = functionsInvoke.mock.calls[0]?.[1];
    expect(body?.body?.source).toBeUndefined();
  });
});

const POOL_SESSION_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const POOL_RECIPE_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const POOL_ROW_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

function poolServeBody() {
  return {
    source: 'pool',
    sessionId: POOL_SESSION_ID,
    poolRecipeId: POOL_RECIPE_ID,
    wasExploration: false,
    recipe: {
      id: POOL_ROW_ID,
      title: 'Bean stew',
      minutes: 20,
      servings: 2,
      ingredients: [{ name: 'Beans', amount: 200, unit: 'g', from_pantry: true, notes: null }],
      steps: ['Simmer the beans.'],
      nutrition_disclaimer: 'Estimate only.',
      poolRecipeId: POOL_RECIPE_ID,
      source: 'pool',
    },
  };
}

describe('useServePoolRecipe', () => {
  beforeEach(() => {
    useOnboardingStore.setState({ preferencesLoadFailed: false });
    supabaseAuth.getSession.mockResolvedValue({
      data: { session: { access_token: 'test-token' } },
      error: null,
    });
  });

  test('requests the pool and returns the mirrored recipe', async () => {
    functionsInvoke.mockResolvedValueOnce({ data: poolServeBody(), error: null });
    const fetchSpy = jest.spyOn(global, 'fetch');
    const { result } = await renderHook(() => useServePoolRecipe(), { wrapper: createWrapper() });

    let served: Awaited<ReturnType<typeof result.current.mutateAsync>> | undefined;
    await act(async () => {
      served = await result.current.mutateAsync({
        ingredients: ['beans'],
        pantryMode: 'mainly_pantry',
        sessionId: null,
      });
    });

    expect(served).toMatchObject({
      status: 'served',
      sessionId: POOL_SESSION_ID,
      poolRecipeId: POOL_RECIPE_ID,
      recipe: { id: POOL_ROW_ID, title: 'Bean stew', poolRecipeId: POOL_RECIPE_ID },
    });
    expect(functionsInvoke).toHaveBeenCalledWith(
      'ai-meal-proxy',
      expect.objectContaining({
        headers: { 'x-idempotency-key': 'idem-key-1' },
        body: expect.objectContaining({
          source: 'pool',
          sessionId: null,
          ingredients: ['beans'],
          pantry_mode: 'mainly_pantry',
          forceRefresh: false,
        }),
      }),
    );
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  test('returns pool_empty with its reason', async () => {
    functionsInvoke.mockResolvedValueOnce({
      data: { status: 'pool_empty', sessionId: POOL_SESSION_ID, reason: 'no_safe_candidates' },
      error: null,
    });
    const { result } = await renderHook(() => useServePoolRecipe(), { wrapper: createWrapper() });

    let served: Awaited<ReturnType<typeof result.current.mutateAsync>> | undefined;
    await act(async () => {
      served = await result.current.mutateAsync({ ingredients: ['beans'], pantryMode: 'mainly_pantry' });
    });

    expect(served).toEqual({
      status: 'pool_empty',
      sessionId: POOL_SESSION_ID,
      reason: 'no_safe_candidates',
    });
    expect(
      parsePoolServeResult({ status: 'pool_empty', sessionId: POOL_SESSION_ID, reason: 'pantry_too_small' }),
    ).toEqual({
      status: 'pool_empty',
      sessionId: POOL_SESSION_ID,
      reason: 'pantry_too_small',
    });
  });

  test('replays when the same idempotency key is sent again', async () => {
    functionsInvoke.mockResolvedValue({ data: poolServeBody(), error: null });
    const { result } = await renderHook(() => useServePoolRecipe(), { wrapper: createWrapper() });

    let first: Awaited<ReturnType<typeof result.current.mutateAsync>> | undefined;
    let second: Awaited<ReturnType<typeof result.current.mutateAsync>> | undefined;
    await act(async () => {
      first = await result.current.mutateAsync({ ingredients: ['beans'], pantryMode: 'mainly_pantry' });
      second = await result.current.mutateAsync({
        ingredients: ['beans'],
        pantryMode: 'mainly_pantry',
        sessionId: POOL_SESSION_ID,
      });
    });

    expect(second).toEqual(first);
    expect(functionsInvoke).toHaveBeenNthCalledWith(
      1,
      'ai-meal-proxy',
      expect.objectContaining({ headers: { 'x-idempotency-key': 'idem-key-1' } }),
    );
    expect(functionsInvoke).toHaveBeenNthCalledWith(
      2,
      'ai-meal-proxy',
      expect.objectContaining({
        headers: { 'x-idempotency-key': 'idem-key-1' },
        body: expect.objectContaining({ source: 'pool', sessionId: POOL_SESSION_ID }),
      }),
    );
  });
});
