import { notifyManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, screen } from '@testing-library/react-native';
import React from 'react';
import { ScrollView } from 'react-native';

jest.mock('@/features/preferences/components/MealPreferencesSelector', () => ({
  MealPreferencesSelector: () => null,
}));

jest.mock('@/features/suggestions/components/RecipeGenerationPreview', () => ({
  RecipeGenerationButton: ({ title }: { title: string }) => {
    const { Text } = require('react-native');
    return <Text>{title}</Text>;
  },
  RecipeGenerationPreview: () => null,
}));

jest.mock('@/features/suggestions/hooks/useIllustrationQuota', () => ({
  useIllustrationQuota: () => ({ label: null, tier: 'free' }),
}));

jest.mock('expo-crypto', () => ({
  randomUUID: () => '11111111-1111-4111-8111-111111111111',
}));

jest.mock('@/shared/api/supabase', () => {
  const actual = jest.requireActual<typeof import('@/shared/api/supabase')>('@/shared/api/supabase');
  return {
    ...actual,
    getSupabaseConfigError: () => null,
    formatSupabaseNetworkError: (error: unknown) => (error instanceof Error ? error.message : String(error)),
  };
});

import { SuggestionsScreen } from '@/features/suggestions/screens/SuggestionsScreen';
import { usePantryStore } from '@/features/pantry/state/pantryStore';
import { bg } from '@/shared/i18n/strings';
import { useOnboardingStore } from '@/shared/storage/onboardingStore';
import { supabaseAuth, functionsInvoke, supabaseRpc } from '@/test/mocks/supabase';
import { renderWithTheme } from '@/test/renderWithTheme';

const mockAddFavorite = jest.fn();
const mockAddManyItems = jest.fn();

let mockBusy = false;

jest.mock('@/features/suggestions/hooks/useRecipeGenerationProgress', () => ({
  useRecipeGenerationProgress: () => ({
    progress: { value: 1 },
    stepIndex: 0,
    message: 'Done',
    revealed: true,
    busy: mockBusy,
    reduceMotion: true,
  }),
}));

const aiRecipe = {
  status: 'success' as const,
  id: 'recipe-1',
  title: 'Cheese toast',
  minutes: 10,
  servings: 1,
  ingredients: [{ name: 'Cheddar', amount: 1, unit: 'count', from_pantry: false }],
  steps: ['Melt the cheddar.'],
  nutrition_disclaimer: 'Estimate only.',
  poolEnabled: false,
};

let mockGenerateData: typeof aiRecipe | undefined = aiRecipe;
const mockMutate = jest.fn();

jest.mock('@/features/suggestions/hooks/useSuggestionsQuery', () => {
  const actual = jest.requireActual<typeof import('@/features/suggestions/hooks/useSuggestionsQuery')>(
    '@/features/suggestions/hooks/useSuggestionsQuery',
  );
  return {
    ...actual,
    useGenerateSuggestion: () => ({
      data: mockGenerateData,
      isPending: false,
      isError: false,
      error: null,
      mutate: mockMutate,
      reset: jest.fn(),
    }),
  };
});

jest.mock('@/features/favorites/hooks/useFavorites', () => ({
  useFavorites: () => ({
    favorites: [],
    userId: 'user-1',
    isLoading: false,
    isFavorite: () => false,
    addFavorite: mockAddFavorite,
    removeFavorite: jest.fn(),
    isToggling: false,
  }),
}));

jest.mock('@/features/shopping/hooks/useShoppingList', () => ({
  useShoppingList: () => ({
    userId: 'user-1',
    addManyItems: mockAddManyItems,
    isAddingMany: false,
  }),
  readMutationError: (error: unknown) => (error instanceof Error ? error.message : 'error'),
}));

let mockAuth: { userId: string | undefined; isLoading: boolean } = { userId: 'user-1', isLoading: false };

jest.mock('@/features/auth/hooks/useAuthSession', () => ({
  useAuthSession: () => mockAuth,
}));

jest.mock('@/features/family/state/useHouseholdProfiles', () => ({
  useHouseholdProfiles: () => ({ profiles: [], isLoading: false, error: null }),
}));

jest.mock('@/features/family/state/useDinnerShare', () => ({
  useDinnerShare: () => ({
    activeShareId: null,
    isLoadingActive: false,
    activeShareError: null,
    summary: null,
    isLoadingSummary: false,
    summaryError: null,
  }),
}));

describe('SuggestionsScreen recipe safety', () => {
  beforeAll(() => {
    notifyManager.setScheduler((callback) => {
      callback();
    });
  });

  beforeEach(() => {
    mockAddFavorite.mockReset();
    mockAddFavorite.mockResolvedValue(undefined);
    mockAddManyItems.mockReset();
    mockGenerateData = aiRecipe;
    usePantryStore.setState({ items: [] });
    useOnboardingStore.setState({ allergens: ['Dairy'], preferencesLoadFailed: false, spiceRack: [] });
    supabaseRpc.mockClear();
  });

  test('does not favorite or shop an unsafe recipe', async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    await renderWithTheme(
      <QueryClientProvider client={queryClient}>
        <SuggestionsScreen
          navigation={{ navigate: jest.fn(), getParent: () => ({ navigate: jest.fn() }) } as never}
          route={{ key: 'Suggestions', name: 'Suggestions', params: undefined } as never}
        />
      </QueryClientProvider>,
    );

    await fireEvent.press(screen.getByLabelText(bg.suggestions.favorite));
    await fireEvent.press(screen.getByText(bg.suggestions.addMissingToShopping));

    expect(mockAddFavorite).not.toHaveBeenCalled();
    expect(mockAddManyItems).not.toHaveBeenCalled();
    expect(supabaseRpc).not.toHaveBeenCalled();
  });
});

const POOL_SESSION_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const FIRST_POOL_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const SECOND_POOL_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const FIRST_ROW_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const SECOND_ROW_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

function poolBody(poolRecipeId: string, rowId: string, title: string) {
  return {
    source: 'pool',
    sessionId: POOL_SESSION_ID,
    poolRecipeId,
    wasExploration: false,
    recipe: {
      id: rowId,
      title,
      minutes: 20,
      servings: 2,
      ingredients: [{ name: 'Beans', amount: 200, unit: 'g', from_pantry: true, notes: null }],
      steps: ['Simmer the beans.'],
      nutrition_disclaimer: 'Estimate only.',
      poolRecipeId,
      source: 'pool',
    },
  };
}

function interactionEvents(): Array<{ p_recipe_id?: string; p_event?: string }> {
  const events: Array<{ p_recipe_id?: string; p_event?: string }> = [];
  for (const call of supabaseRpc.mock.calls) {
    if (call[0] !== 'record_recipe_interaction') continue;
    const args = call[1];
    if (!args) continue;
    events.push({
      p_recipe_id: typeof args.p_recipe_id === 'string' ? args.p_recipe_id : undefined,
      p_event: typeof args.p_event === 'string' ? args.p_event : undefined,
    });
  }
  return events;
}

async function press(element: Parameters<typeof fireEvent.press>[0]) {
  await act(async () => {
    fireEvent.press(element);
    await Promise.resolve();
  });
}

function renderSuggestions(parentNavigate: jest.Mock = jest.fn(), dispatch: jest.Mock = jest.fn()) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return renderWithTheme(
    <QueryClientProvider client={queryClient}>
      <SuggestionsScreen
        navigation={{ navigate: jest.fn(), dispatch, getParent: () => ({ navigate: parentNavigate }) } as never}
        route={{ key: 'Suggestions', name: 'Suggestions', params: undefined } as never}
      />
    </QueryClientProvider>,
  );
}

describe('SuggestionsScreen pool actions', () => {
  beforeEach(() => {
    mockGenerateData = {
      ...aiRecipe,
      title: 'Tomato eggs',
      poolEnabled: true,
      ingredients: [{ name: 'Eggs', amount: 2, unit: 'count', from_pantry: true }],
      steps: ['Cook the eggs.'],
    };
    useOnboardingStore.setState({ allergens: [], preferencesLoadFailed: false, spiceRack: [] });
    usePantryStore.setState({ items: [{ id: 'beans', name: 'Beans' }] });
    supabaseAuth.getSession.mockResolvedValue({
      data: { session: { access_token: 'test-token' } },
      error: null,
    });
    supabaseRpc.mockClear();
    let serveCount = 0;
    functionsInvoke.mockImplementation(async (_name, init) => {
      const source = init?.body?.source;
      if (source === 'pool') {
        serveCount += 1;
        const second = serveCount > 1;
        return {
          data: poolBody(
            second ? SECOND_POOL_ID : FIRST_POOL_ID,
            second ? SECOND_ROW_ID : FIRST_ROW_ID,
            second ? 'Lentil soup' : 'Bean stew',
          ),
          error: null,
        };
      }
      return { data: null, error: null };
    });
  });

  test('does not send pool events for an AI recipe without poolRecipeId', async () => {
    await renderSuggestions();

    await fireEvent.press(screen.getByLabelText(bg.suggestions.favorite));
    await fireEvent.press(screen.getByLabelText(bg.suggestions.collapse));
    await fireEvent.press(screen.getByLabelText(bg.suggestions.expand));

    expect(mockAddFavorite).toHaveBeenCalled();
    expect(interactionEvents()).toEqual([]);
  });

  test('sends skipped only when show another happens before details are opened', async () => {
    await renderSuggestions();

    await press(screen.getByText(bg.suggestions.showAnother));
    expect(await screen.findByText('Bean stew')).toBeTruthy();
    expect(screen.getByLabelText(bg.suggestions.expand)).toBeTruthy();
    expect(interactionEvents()).toEqual([]);

    await press(screen.getByText(bg.suggestions.showAnother));
    expect(await screen.findByText('Lentil soup')).toBeTruthy();

    expect(interactionEvents()).toEqual([
      expect.objectContaining({ p_recipe_id: FIRST_POOL_ID, p_event: 'skipped' }),
    ]);
  });

  test('does not send skipped after the pool recipe details were opened', async () => {
    await renderSuggestions();

    await press(screen.getByText(bg.suggestions.showAnother));
    expect(await screen.findByText('Bean stew')).toBeTruthy();
    await press(screen.getByLabelText(bg.suggestions.expand));

    expect(interactionEvents()).toEqual([
      expect.objectContaining({ p_recipe_id: FIRST_POOL_ID, p_event: 'opened' }),
    ]);

    await press(screen.getByText(bg.suggestions.showAnother));
    expect(await screen.findByText('Lentil soup')).toBeTruthy();

    expect(interactionEvents().map((event) => event.p_event)).toEqual(['opened']);
  });

  test('shows an explanation and the AI button when the pool is empty', async () => {
    await renderSuggestions();
    expect(await screen.findByText('Tomato eggs')).toBeTruthy();

    functionsInvoke.mockResolvedValue({
      data: { status: 'pool_empty', sessionId: POOL_SESSION_ID, reason: 'no_safe_candidates' },
      error: null,
    });
    await press(screen.getByText(bg.suggestions.showAnother));

    expect(await screen.findByText(bg.suggestions.poolEmptyTitle)).toBeTruthy();
    expect(screen.getByText(bg.suggestions.poolEmptyNone)).toBeTruthy();
    expect(screen.getByText(bg.suggestions.createCustomWithAi)).toBeTruthy();
    expect(screen.queryByText('Bean stew')).toBeNull();
    expect(screen.queryByText('Tomato eggs')).toBeNull();
  });

  test('a pool quota refusal shows the quota message and opens the paywall', async () => {
    const parentNavigate = jest.fn();
    await renderSuggestions(parentNavigate);
    expect(await screen.findByText('Tomato eggs')).toBeTruthy();

    functionsInvoke.mockResolvedValue({
      data: { error: 'daily_quota_exceeded', code: 'QUOTA_EXCEEDED', tier: 'free', daily: 5, limit: 5 },
      error: new Error('Edge Function returned a non-2xx status code'),
    });
    await press(screen.getByText(bg.suggestions.showAnother));

    expect(await screen.findByText(bg.suggestions.quotaExceeded)).toBeTruthy();
    expect(parentNavigate).toHaveBeenCalledWith('Paywall');
  });
});

describe('SuggestionsScreen sign-in message', () => {
  afterEach(() => {
    mockAuth = { userId: 'user-1', isLoading: false };
  });

  test('stays quiet while the session is still loading', async () => {
    mockAuth = { userId: undefined, isLoading: true };
    await renderSuggestions();

    expect(screen.queryByText(bg.suggestions.signIn)).toBeNull();
  });

  test('asks to sign in once auth resolved to signed out', async () => {
    mockAuth = { userId: undefined, isLoading: false };
    await renderSuggestions();

    expect(screen.getByText(bg.suggestions.signIn)).toBeTruthy();
  });
});

describe('SuggestionsScreen floating generate button', () => {
  beforeEach(() => {
    mockGenerateData = aiRecipe;
    mockBusy = false;
    mockMutate.mockReset();
    useOnboardingStore.setState({ allergens: [], preferencesLoadFailed: false, spiceRack: [] });
    usePantryStore.setState({ items: [{ id: 'beans', name: 'Beans' }] });
  });

  test('is there before anything was generated', async () => {
    mockGenerateData = undefined;
    await renderSuggestions();

    expect(screen.getByText(bg.suggestions.generate)).toBeTruthy();
  });

  test('is hidden while a generated recipe is shown', async () => {
    await renderSuggestions();

    expect(screen.getByText(bg.cookMode.open)).toBeTruthy();
    expect(screen.queryByText(bg.suggestions.generate)).toBeNull();
  });

  test('stays to show progress while another recipe is generating', async () => {
    mockBusy = true;
    await renderSuggestions();

    expect(screen.getByText(bg.suggestions.generate)).toBeTruthy();
  });

  test('scrolls to a newly generated recipe once, not on later layouts', async () => {
    const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => undefined);
    mockMutate.mockImplementation((_input, options) => options.onSuccess(aiRecipe));
    await renderSuggestions();
    const layout = { nativeEvent: { layout: { x: 0, y: 600, width: 390, height: 500 } } };

    await fireEvent(screen.getByTestId('generated-recipe'), 'layout', layout);
    expect(scrollTo).not.toHaveBeenCalled();

    await press(screen.getByText(bg.suggestions.regenerate));
    await fireEvent(screen.getByTestId('generated-recipe'), 'layout', layout);
    await fireEvent(screen.getByTestId('generated-recipe'), 'layout', layout);

    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(scrollTo.mock.calls[0][0]).toEqual(expect.objectContaining({ animated: false }));
    scrollTo.mockRestore();
  });
});

describe('SuggestionsScreen cooking entry', () => {
  beforeEach(() => {
    mockGenerateData = aiRecipe;
    mockBusy = false;
    useOnboardingStore.setState({ allergens: [], preferencesLoadFailed: false, spiceRack: [] });
  });

  test('offers cook mode and no Start cooking button', async () => {
    const dispatch = jest.fn();
    await renderSuggestions(jest.fn(), dispatch);

    expect(screen.queryByText('Start cooking')).toBeNull();

    await press(screen.getByText(bg.cookMode.open));

    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({ payload: expect.objectContaining({ name: 'CookMode' }) }),
    );
  });
});
