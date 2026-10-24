import { notifyManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, screen } from '@testing-library/react-native';
import React from 'react';

jest.mock('@/features/preferences/components/MealPreferencesSelector', () => ({
  MealPreferencesSelector: () => null,
}));

jest.mock('@/features/suggestions/components/RecipeGenerationPreview', () => ({
  RecipeGenerationButton: () => null,
  RecipeGenerationPreview: () => null,
}));

jest.mock('@/features/suggestions/hooks/useIllustrationQuota', () => ({
  useIllustrationQuota: () => ({ label: null, tier: 'free' }),
}));

import { SuggestionsScreen } from '@/features/suggestions/screens/SuggestionsScreen';
import { bg } from '@/shared/i18n/strings';
import { useOnboardingStore } from '@/shared/storage/onboardingStore';
import { renderWithTheme } from '@/test/renderWithTheme';

const mockAddFavorite = jest.fn();
const mockAddManyItems = jest.fn();

jest.mock('@/features/suggestions/hooks/useRecipeGenerationProgress', () => ({
  useRecipeGenerationProgress: () => ({
    progress: { value: 1 },
    stepIndex: 0,
    message: 'Done',
    revealed: true,
    busy: false,
    reduceMotion: true,
  }),
}));

jest.mock('@/features/suggestions/hooks/useSuggestionsQuery', () => {
  const actual = jest.requireActual<typeof import('@/features/suggestions/hooks/useSuggestionsQuery')>(
    '@/features/suggestions/hooks/useSuggestionsQuery',
  );
  return {
    ...actual,
    useGenerateSuggestion: () => ({
      data: {
        status: 'success',
        id: 'recipe-1',
        title: 'Cheese toast',
        minutes: 10,
        servings: 1,
        ingredients: [{ name: 'Cheddar', amount: 1, unit: 'count', from_pantry: false }],
        steps: ['Melt the cheddar.'],
        nutrition_disclaimer: 'Estimate only.',
      },
      isPending: false,
      isError: false,
      error: null,
      mutate: jest.fn(),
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

jest.mock('@/features/pantry/hooks/useStartCooking', () => ({
  useStartCooking: () => ({ startCooking: jest.fn(), isDeducting: false }),
}));

jest.mock('@/features/auth/hooks/useAuthSession', () => ({
  useAuthSession: () => ({ userId: 'user-1', isLoading: false }),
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
    mockAddManyItems.mockReset();
    useOnboardingStore.setState({ allergens: ['Dairy'], preferencesLoadFailed: false, spiceRack: [] });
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
  });
});
