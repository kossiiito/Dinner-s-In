import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, screen } from '@testing-library/react-native';
import React from 'react';

import { FavoritesScreen } from '@/features/favorites/screens/FavoritesScreen';
import { bg } from '@/shared/i18n/strings';
import { renderWithTheme } from '@/test/renderWithTheme';

const mockRecipe = {
  favoriteId: 'favorite-1',
  recipeId: 'recipe-1',
  id: 'recipe-1',
  title: 'Tomato pasta',
  ingredients: [{ name: 'Pasta', amount: 200, unit: 'g' }],
  steps: ['Boil the pasta.'],
};

jest.mock('@/features/favorites/hooks/useFavorites', () => ({
  useFavorites: () => ({
    favorites: [mockRecipe],
    userId: 'user-1',
    isLoading: false,
    removeFavorite: jest.fn(),
  }),
}));

jest.mock('@/features/suggestions/hooks/useIllustrationQuota', () => ({
  useIllustrationQuota: () => ({ label: null, tier: 'free' }),
}));

jest.mock('@/features/suggestions/hooks/useRecipeIllustration', () => ({
  useRecipeIllustration: () => ({ url: undefined, loading: false, error: null, request: jest.fn() }),
}));

jest.mock('@/features/safety/useActiveAllergenRestrictions', () => ({
  useActiveAllergenRestrictions: () => ({ restrictions: [], ready: true }),
}));

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual<typeof import('@react-navigation/native')>('@react-navigation/native'),
  useNavigation: () => ({ canGoBack: () => true, goBack: jest.fn() }),
}));

describe('FavoritesScreen cooking entry', () => {
  test('offers cook mode and no Start cooking button', async () => {
    const dispatch = jest.fn();
    await renderWithTheme(
      <QueryClientProvider client={new QueryClient()}>
        <FavoritesScreen
          navigation={{ dispatch, getParent: () => undefined } as never}
          route={{ key: 'Favorites', name: 'Favorites', params: undefined } as never}
        />
      </QueryClientProvider>,
    );

    expect(screen.queryByText('Start cooking')).toBeNull();

    await fireEvent.press(screen.getByLabelText(`${bg.cookMode.open}: Tomato pasta`));

    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({ payload: expect.objectContaining({ name: 'CookMode' }) }),
    );
  });
});
