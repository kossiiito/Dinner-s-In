import { screen } from '@testing-library/react-native';
import React from 'react';

import { ShoppingScreen } from '@/features/shopping/screens/ShoppingScreen';
import { bg } from '@/shared/i18n/strings';
import { renderWithTheme } from '@/test/renderWithTheme';

let mockAuth: { userId: string | undefined; isLoading: boolean } = { userId: undefined, isLoading: true };

jest.mock('@/features/auth/hooks/useAuthSession', () => ({
  useAuthSession: () => mockAuth,
}));

// While auth resolves the real query is disabled, so it reports not loading and no items.
jest.mock('@/features/shopping/hooks/useShoppingList', () => ({
  ...jest.requireActual<typeof import('@/features/shopping/hooks/useShoppingList')>(
    '@/features/shopping/hooks/useShoppingList',
  ),
  useShoppingList: () => ({
    items: [],
    userId: undefined,
    isLoading: false,
    addItem: jest.fn(),
    toggleItem: jest.fn(),
    removeItem: jest.fn(),
    clearChecked: jest.fn(),
    isAdding: false,
    isClearing: false,
  }),
}));

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual<typeof import('@react-navigation/native')>('@react-navigation/native'),
  useNavigation: () => ({ canGoBack: () => true, goBack: jest.fn() }),
}));

function renderShopping() {
  return renderWithTheme(
    <ShoppingScreen
      navigation={{ navigate: jest.fn() } as never}
      route={{ key: 'Shopping', name: 'Shopping', params: undefined } as never}
    />,
  );
}

describe('ShoppingScreen sign-in message', () => {
  test('stays quiet and shows no empty list while the session is still loading', async () => {
    mockAuth = { userId: undefined, isLoading: true };
    await renderShopping();

    expect(screen.queryByText(bg.shopping.signIn)).toBeNull();
    expect(screen.queryByText(bg.shopping.empty)).toBeNull();
  });

  test('asks to sign in once auth resolved to signed out', async () => {
    mockAuth = { userId: undefined, isLoading: false };
    await renderShopping();

    expect(screen.getByText(bg.shopping.signIn)).toBeTruthy();
  });
});
