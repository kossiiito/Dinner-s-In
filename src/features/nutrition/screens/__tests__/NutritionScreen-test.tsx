import { screen } from '@testing-library/react-native';
import React from 'react';

import { NutritionScreen } from '@/features/nutrition/screens/NutritionScreen';
import { bg } from '@/shared/i18n/strings';
import { renderWithTheme } from '@/test/renderWithTheme';

let mockAuth: { userId: string | undefined; isLoading: boolean } = { userId: undefined, isLoading: true };

jest.mock('@/features/auth/hooks/useAuthSession', () => ({
  useAuthSession: () => mockAuth,
}));

// While auth resolves the real queries are disabled, so they report not loading and no data.
jest.mock('@/features/nutrition/hooks/useNutritionProfileSync', () => ({
  useNutritionProfileSync: () => ({
    profile: null,
    targets: null,
    userId: undefined,
    isLoading: false,
    saveProfile: jest.fn(),
    isSaving: false,
    saveSuccess: false,
  }),
}));

jest.mock('@/features/favorites/hooks/useFavorites', () => ({
  useFavorites: () => ({ favorites: [], isLoading: false, removeFavorite: jest.fn(), isToggling: false }),
}));

jest.mock('@/features/nutrition/hooks/useNutritionLogs', () => ({
  useNutritionLogs: () => ({
    logs: [],
    totals: { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 },
    isLoading: false,
    addFromFavorite: jest.fn(),
    isAddingFromFavorite: false,
    addFreeText: jest.fn(),
    isAddingFreeText: false,
    removeLog: jest.fn(),
  }),
}));

jest.mock('react-native-reanimated', () => {
  const { View: MockView } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: { View: MockView },
    useAnimatedStyle: () => ({}),
    useReducedMotion: () => true,
    useSharedValue: (initial: number) => ({ value: initial }),
    withSpring: (to: number) => to,
    withTiming: (to: number) => to,
  };
});

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual<typeof import('@react-navigation/native')>('@react-navigation/native'),
  useNavigation: () => ({ canGoBack: () => true, goBack: jest.fn() }),
}));

function renderNutrition() {
  return renderWithTheme(
    <NutritionScreen
      navigation={{ navigate: jest.fn() } as never}
      route={{ key: 'Nutrition', name: 'Nutrition', params: undefined } as never}
    />,
  );
}

describe('NutritionScreen while auth is loading', () => {
  beforeEach(() => {
    mockAuth = { userId: undefined, isLoading: true };
  });

  test('shows no sign-in message', async () => {
    await renderNutrition();

    expect(screen.queryByText(bg.nutrition.signIn)).toBeNull();
  });

  test('does not open the empty profile form or claim empty lists', async () => {
    await renderNutrition();

    expect(screen.queryByText(bg.nutrition.height)).toBeNull();
    expect(screen.queryByText(bg.nutrition.logFavoriteEmpty)).toBeNull();
    expect(screen.queryByText(bg.nutrition.logListEmpty)).toBeNull();
  });
});

describe('NutritionScreen once auth resolved to signed out', () => {
  test('asks to sign in', async () => {
    mockAuth = { userId: undefined, isLoading: false };
    await renderNutrition();

    expect(screen.getByText(bg.nutrition.signIn)).toBeTruthy();
  });
});
