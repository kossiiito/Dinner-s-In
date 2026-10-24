import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NavigationContext } from '@react-navigation/core';
import { fireEvent, renderHook, waitFor } from '@testing-library/react-native';
import React from 'react';

import { resetAuthScopedObservationForTests } from '@/features/auth/authScopedState';
import { signOutIfIdle, touchLastActiveAt } from '@/features/auth/sessionIdle';
import { useAuthSession } from '@/features/auth/hooks/useAuthSession';
import { SettingsScreen } from '@/features/settings/screens/SettingsScreen';
import { getSupabaseAuthStorageKey } from '@/shared/api/supabase';
import { bg } from '@/shared/i18n/strings';
import { renderWithTheme } from '@/test/renderWithTheme';

const networkError = {
  name: 'AuthRetryableFetchError',
  message: 'Network request failed',
  status: 0,
};

const storedSession = {
  access_token: 'token',
  refresh_token: 'refresh',
  expires_at: 4_000_000_000,
  user: {
    id: 'user-1',
    aud: 'authenticated',
    email: 'cook@example.com',
    created_at: '2020-01-01T00:00:00.000Z',
    identities: [{ provider: 'email' }],
    app_metadata: { providers: ['email'] },
  },
};

const mockStopAutoRefresh = jest.fn(async () => undefined);
const mockSignOut = jest.fn(async (): Promise<{ error: typeof networkError | null }> => ({ error: null }));
const mockAuthEvents: { listener: ((event: string, session: unknown) => void) | null } = { listener: null };

async function mockReadStoredSession(): Promise<{ data: { session: typeof storedSession | null }; error: null }> {
  const raw = await AsyncStorage.getItem(getSupabaseAuthStorageKey());
  return { data: { session: raw ? (JSON.parse(raw) as typeof storedSession) : null }, error: null };
}

jest.mock('@/features/preferences/components/AllergenTagField', () => ({ AllergenTagField: () => null }));
jest.mock('@/features/preferences/components/DietTagSelector', () => ({ DietTagSelector: () => null }));
jest.mock('@/features/preferences/components/MealPreferencesSelector', () => ({ MealPreferencesSelector: () => null }));
jest.mock('@/features/preferences/components/SpiceRackModal', () => ({ SpiceRackModal: () => null }));
jest.mock('@/features/onboarding/components/GoalSelector', () => ({ GoalSelector: () => null }));
jest.mock('@/features/home/components/PremiumCtaCard', () => ({ PremiumCtaCard: () => null }));
jest.mock('@/features/settings/components/DeleteAccountModal', () => ({ DeleteAccountModal: () => null }));

jest.mock('expo-web-browser', () => ({
  maybeCompleteAuthSession: jest.fn(),
  openAuthSessionAsync: jest.fn(),
}));

jest.mock('@/shared/ads/adsConsent', () => ({
  isAdsPrivacyOptionsRequired: jest.fn(async () => false),
  openAdsPrivacyOptionsForm: jest.fn(async () => false),
  resetAdsConsentForTesting: jest.fn(async () => undefined),
}));

jest.mock('@/shared/api/supabase', () => {
  const actual = jest.requireActual('@/shared/api/supabase') as typeof import('@/shared/api/supabase');
  return {
    ...actual,
    formatSupabaseNetworkError: (error: unknown) => (error instanceof Error ? error.message : String(error)),
    getSupabase: () => ({
      auth: {
        stopAutoRefresh: () => mockStopAutoRefresh(),
        signOut: () => mockSignOut(),
        getSession: () => mockReadStoredSession(),
        onAuthStateChange: (callback: (event: string, session: unknown) => void) => {
          mockAuthEvents.listener = callback;
          return { data: { subscription: { unsubscribe: jest.fn() } } };
        },
      },
    }),
  };
});

function storageKey(): string {
  return getSupabaseAuthStorageKey();
}

function relatedKeys(): string[] {
  const key = storageKey();
  return [key, `${key}-code-verifier`, `${key}-user`];
}

function fallbackClears(): string[][] {
  return (AsyncStorage.multiRemove as jest.Mock).mock.calls
    .map((call) => call[0] as string[])
    .filter((keys) => relatedKeys().every((key) => keys.includes(key)));
}

async function seedSession(): Promise<void> {
  const [key, verifier, user] = relatedKeys();
  await AsyncStorage.setItem(key, JSON.stringify(storedSession));
  await AsyncStorage.setItem(verifier, 'verifier');
  await AsyncStorage.setItem(user, '{"user":true}');
  (AsyncStorage.multiRemove as jest.Mock).mockClear();
  mockStopAutoRefresh.mockClear();
}

beforeEach(async () => {
  mockAuthEvents.listener = null;
  mockSignOut.mockReset();
  mockSignOut.mockResolvedValue({ error: null });
  mockStopAutoRefresh.mockClear();
  resetAuthScopedObservationForTests();
  await AsyncStorage.clear();
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('signOut', () => {
  test('clears the device session and shows a message when the server cannot be reached', async () => {
    await seedSession();
    mockSignOut.mockResolvedValue({ error: networkError });

    const { result, unmount } = await renderHook(() => useAuthSession());
    await waitFor(() => expect(result.current.userId).toBe('user-1'));

    await expect(result.current.signOut()).resolves.toBe(bg.settings.signedOutOffline);
    await waitFor(() => expect(result.current.session).toBeNull());
    expect(mockStopAutoRefresh).toHaveBeenCalled();
    expect(fallbackClears()).toHaveLength(1);
    for (const key of relatedKeys()) {
      expect(await AsyncStorage.getItem(key)).toBeNull();
    }
    await expect(mockReadStoredSession()).resolves.toEqual({ data: { session: null }, error: null });
    unmount();
  });

  test('shows the offline message in Settings', async () => {
    await seedSession();
    mockSignOut.mockResolvedValue({ error: networkError });
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const navigation = {
      isFocused: () => true,
      addListener: () => () => undefined,
    };
    const screen = await renderWithTheme(
      <QueryClientProvider client={queryClient}>
        <NavigationContext.Provider value={navigation as never}>
          <SettingsScreen />
        </NavigationContext.Provider>
      </QueryClientProvider>,
    );

    await waitFor(() => expect(screen.getByText(bg.settings.signOut)).toBeTruthy());
    fireEvent.press(screen.getByText(bg.settings.signOut));

    await waitFor(() => expect(screen.getByText(bg.settings.signedOutOffline)).toBeTruthy());
    expect(await AsyncStorage.getItem(storageKey())).toBeNull();
    screen.unmount();
    queryClient.clear();
  });

  test('does not clear storage itself when signOut succeeds', async () => {
    await seedSession();
    mockSignOut.mockImplementation(async () => {
      for (const key of relatedKeys()) await AsyncStorage.removeItem(key);
      mockAuthEvents.listener?.('SIGNED_OUT', null);
      return { error: null };
    });

    const { result, unmount } = await renderHook(() => useAuthSession());
    await waitFor(() => expect(result.current.userId).toBe('user-1'));
    (AsyncStorage.multiRemove as jest.Mock).mockClear();

    await expect(result.current.signOut()).resolves.toBeNull();
    await waitFor(() => expect(result.current.session).toBeNull());
    expect(fallbackClears()).toHaveLength(0);
    expect(mockStopAutoRefresh).not.toHaveBeenCalled();
    unmount();
  });
});

describe('signOutIfIdle', () => {
  test('removes the stored session and returns true when idle sign-out hits a network error', async () => {
    await seedSession();
    const now = 1_700_000_000_000;
    const nowSpy = jest.spyOn(Date, 'now');
    nowSpy.mockReturnValue(now - 9 * 60 * 60 * 1000);
    await touchLastActiveAt();
    nowSpy.mockReturnValue(now);
    mockSignOut.mockResolvedValue({ error: networkError });

    await expect(signOutIfIdle()).resolves.toBe(true);
    for (const key of relatedKeys()) {
      expect(await AsyncStorage.getItem(key)).toBeNull();
    }
  });
});
