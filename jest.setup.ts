// ThemeProvider persists the theme through AsyncStorage. The native module is
// null under Jest, so themed components cannot render without this mock.
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

// Vector icons pull expo-font, which requires expo-asset. That package is not
// installed, and these tests assert labels rather than glyph rendering.
jest.mock('@expo/vector-icons', () => {
  const React = require('react');
  const { Text } = require('react-native');

  function Icon(props: { name?: string }) {
    return React.createElement(Text, props, props.name ?? '');
  }

  const icons = { __esModule: true as const, default: Icon };

  return new Proxy(icons, {
    get(target, prop: string | symbol) {
      if (typeof prop === 'string' && prop in target) {
        return target[prop as keyof typeof target];
      }
      return Icon;
    },
  });
});

// Supabase client never opens a real connection. `functions.invoke('ai-meal-proxy')`
// returns the canned recipe in src/test/fixtures/mealRecipe.ts.
jest.mock('@supabase/supabase-js', () => {
  const { createClient } = require('./src/test/mocks/supabase');
  return {
    createClient: (...args: unknown[]) => createClient(...args),
  };
});

// RevenueCat SDK is loaded dynamically by the billing adapter.
jest.mock('react-native-purchases', () => {
  const { purchasesMock, LOG_LEVEL } = require('./src/test/mocks/purchases');
  return {
    __esModule: true,
    default: purchasesMock,
    LOG_LEVEL,
  };
});

beforeEach(() => {
  const { resetSupabaseMock } = require('./src/test/mocks/supabase');
  const { resetPurchasesMock } = require('./src/test/mocks/purchases');
  resetSupabaseMock();
  resetPurchasesMock();
});
