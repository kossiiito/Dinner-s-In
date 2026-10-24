import { notifyManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react-native';
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { useAuthenticatedPreferences } from '@/features/preferences/hooks/useAuthenticatedPreferences';
import { usePreferencesSync } from '@/features/preferences/hooks/usePreferencesSync';
import { DEFAULT_MEAL_PREFERENCES } from '@/features/preferences/mealPreferences';
import { SettingsScreen } from '@/features/settings/screens/SettingsScreen';
import { bg } from '@/shared/i18n/strings';
import { useOnboardingStore } from '@/shared/storage/onboardingStore';
import { ThemeProvider } from '@/shared/theme/ThemeProvider';

jest.mock('@/features/preferences/components/MealPreferencesSelector', () => {
  const React = require('react');
  const { Pressable, Text } = require('react-native');
  return {
    MealPreferencesSelector: () => null,
    PreferenceChip: ({ label, onPress }: { label: string; onPress?: () => void }) =>
      React.createElement(Pressable, { onPress }, React.createElement(Text, null, label)),
  };
});

jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual<typeof import('@react-navigation/native')>('@react-navigation/native');
  return {
    ...actual,
    useFocusEffect: () => undefined,
  };
});

jest.mock('@/shared/ads/adsConsent', () => ({
  isAdsPrivacyOptionsRequired: async () => false,
  openAdsPrivacyOptionsForm: async () => false,
  resetAdsConsentForTesting: async () => false,
}));

jest.mock('@/features/auth/hooks/useAuthSession', () => ({
  useAuthSession: () => ({
    userId: 'user-1',
    user: { id: 'user-1', email: 'a@example.com' },
    signOut: jest.fn(),
  }),
}));

const mockFrom = jest.fn();

jest.mock('@/shared/api/supabase', () => {
  const actual = jest.requireActual<typeof import('@/shared/api/supabase')>('@/shared/api/supabase');
  return {
    ...actual,
    getSupabase: () => ({
      from: (table: string) => mockFrom(table),
    }),
  };
});

const STALE_MESSAGE =
  'Предпочитанията са променени от друго устройство. Заредихме последната версия — прегледайте и запазете отново.';

type DbAction = 'select' | 'insert' | 'update';

type DbCall = {
  table: string;
  action: DbAction;
  filters: { column: string; value: unknown }[];
  payload?: unknown;
};

type DbResult = { data: unknown; error: { message: string; code?: string } | null };

const calls: DbCall[] = [];
let respond: (call: DbCall) => DbResult = () => ({ data: null, error: { message: 'missing mock' } });

function createBuilder(table: string) {
  let action: DbAction = 'select';
  let payload: unknown;
  const filters: { column: string; value: unknown }[] = [];
  let settled = false;
  let cached: DbResult = { data: null, error: null };

  const finish = () => {
    if (settled) return cached;
    settled = true;
    const call: DbCall = { table, action, filters: [...filters], payload };
    calls.push(call);
    cached = respond(call);
    return cached;
  };

  const api = {
    select: () => api,
    insert: (next: unknown) => {
      action = 'insert';
      payload = next;
      return api;
    },
    update: (next: unknown) => {
      action = 'update';
      payload = next;
      return api;
    },
    eq: (column: string, value: unknown) => {
      filters.push({ column, value });
      return api;
    },
    maybeSingle: () => Promise.resolve().then(() => finish()),
    single: () => Promise.resolve().then(() => finish()),
    then: (onFulfilled?: (value: DbResult) => unknown, onRejected?: (reason: unknown) => unknown) =>
      Promise.resolve()
        .then(() => finish())
        .then(onFulfilled, onRejected),
  };
  return api;
}

function callsFor(table: string, action: DbAction): DbCall[] {
  return calls.filter((call) => call.table === table && call.action === action);
}

function filterValue(call: DbCall, column: string): unknown {
  return call.filters.find((filter) => filter.column === column)?.value;
}

function remoteRow(updatedAt: string) {
  return {
    diet_tags: ['vegan'],
    allergens: ['Peanuts'],
    household_size: 2,
    prefs_json: {
      goals: [],
      meal_preferences: DEFAULT_MEAL_PREFERENCES,
      spice_rack: ['cumin'],
    },
    updated_at: updatedAt,
  };
}

function profileSelect(): DbResult {
  return { data: { onboarding_completed_at: '2026-01-01T00:00:00+00:00' }, error: null };
}

function resetStore(patch: Partial<ReturnType<typeof useOnboardingStore.getState>> = {}) {
  useOnboardingStore.setState({
    displayName: '',
    goals: [],
    dietTags: [],
    allergens: [],
    householdSize: 2,
    mealPreferences: DEFAULT_MEAL_PREFERENCES,
    spiceRack: [],
    completed: true,
    prefsSynced: true,
    isDirty: false,
    updatedAt: null,
    remoteUpdatedAt: null,
    ownerUserId: 'user-1',
    hasHydrated: true,
    hydrationFailed: false,
    remoteReconciled: false,
    preferencesLoadFailed: false,
    preferencesStaleNotice: false,
    ...patch,
  });
}

function createWrapper() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

const initialMetrics = {
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
  frame: { x: 0, y: 0, width: 390, height: 844 },
};

beforeAll(async () => {
  notifyManager.setScheduler((callback) => {
    callback();
  });
  await useOnboardingStore.persist.rehydrate();
});

beforeEach(() => {
  calls.length = 0;
  respond = () => ({ data: null, error: { message: 'missing mock' } });
  mockFrom.mockReset();
  mockFrom.mockImplementation((table: string) => createBuilder(table));
  resetStore();
});

describe('preferences reconcile', () => {
  test('failed load keeps remoteReconciled false and syncNow does not write', async () => {
    respond = () => ({ data: null, error: { message: 'offline' } });
    resetStore({
      remoteReconciled: false,
      preferencesLoadFailed: false,
      isDirty: true,
      prefsSynced: false,
      allergens: ['Milk'],
      completed: true,
    });

    await renderHook(() => useAuthenticatedPreferences(), { wrapper: createWrapper() });

    await waitFor(() => {
      expect(useOnboardingStore.getState().preferencesLoadFailed).toBe(true);
    });
    expect(useOnboardingStore.getState().remoteReconciled).toBe(false);
    expect(useOnboardingStore.getState().isDirty).toBe(true);
    expect(useOnboardingStore.getState().allergens).toEqual(['Milk']);

    const sync = await renderHook(() => usePreferencesSync(), { wrapper: createWrapper() });
    await act(async () => {
      await expect(sync.result.current.syncNow()).rejects.toThrow();
    });

    expect(useOnboardingStore.getState().remoteReconciled).toBe(false);
    expect(useOnboardingStore.getState().allergens).toEqual(['Milk']);
    expect(callsFor('preferences', 'update')).toHaveLength(0);
    expect(callsFor('preferences', 'insert')).toHaveLength(0);
    expect(callsFor('profiles', 'update')).toHaveLength(0);
  });

  test('save compares against the server base and stores the returned version', async () => {
    respond = (call) => {
      if (call.table === 'preferences' && call.action === 'update') {
        return { data: [{ updated_at: 'T2' }], error: null };
      }
      if (call.table === 'profiles' && call.action === 'update') {
        return { data: null, error: null };
      }
      return { data: null, error: { message: `unexpected ${call.table} ${call.action}` } };
    };
    resetStore({
      remoteReconciled: true,
      remoteUpdatedAt: 'T1',
      allergens: [],
      isDirty: false,
      prefsSynced: true,
      completed: false,
    });

    const sync = await renderHook(() => usePreferencesSync(), { wrapper: createWrapper() });
    let outcome: Awaited<ReturnType<typeof sync.result.current.syncNow>> | undefined;
    await act(async () => {
      useOnboardingStore.getState().setAllergens(['Milk']);
      outcome = await sync.result.current.syncNow();
    });

    const update = callsFor('preferences', 'update');
    expect(update).toHaveLength(1);
    expect(filterValue(update[0], 'updated_at')).toBe('T1');
    expect(filterValue(update[0], 'user_id')).toBe('user-1');
    expect(update[0].payload).toMatchObject({ allergens: ['Milk'] });
    expect(update[0].payload).not.toHaveProperty('updated_at');
    expect(callsFor('preferences', 'insert')).toHaveLength(0);
    expect(outcome).toMatchObject({ outcome: 'saved', remoteUpdatedAt: 'T2' });
    expect(useOnboardingStore.getState().remoteUpdatedAt).toBe('T2');
    expect(useOnboardingStore.getState().prefsSynced).toBe(true);
    expect(useOnboardingStore.getState().isDirty).toBe(false);
  });

  test('a missed compare-and-swap reloads the server row and shows the conflict message', async () => {
    respond = (call) => {
      if (call.table === 'preferences' && call.action === 'update') {
        return { data: [], error: null };
      }
      if (call.table === 'preferences' && call.action === 'select') {
        return { data: remoteRow('T2'), error: null };
      }
      return { data: null, error: { message: `unexpected ${call.table} ${call.action}` } };
    };
    resetStore({
      remoteReconciled: true,
      remoteUpdatedAt: 'T1',
      allergens: ['Milk'],
      dietTags: [],
      spiceRack: [],
      isDirty: true,
      prefsSynced: false,
      completed: false,
    });

    const sync = await renderHook(() => usePreferencesSync(), { wrapper: createWrapper() });
    let outcome: Awaited<ReturnType<typeof sync.result.current.syncNow>> | undefined;
    await act(async () => {
      outcome = await sync.result.current.syncNow();
    });

    expect(callsFor('preferences', 'update')).toHaveLength(1);
    expect(callsFor('preferences', 'insert')).toHaveLength(0);
    expect(callsFor('profiles', 'update')).toHaveLength(0);
    expect(callsFor('preferences', 'select')).toHaveLength(1);
    expect(outcome).toEqual({ outcome: 'stale', message: STALE_MESSAGE });
    expect(useOnboardingStore.getState().allergens).toEqual(['Peanuts']);
    expect(useOnboardingStore.getState().dietTags).toEqual(['vegan']);
    expect(useOnboardingStore.getState().spiceRack).toEqual(['cumin']);
    expect(useOnboardingStore.getState().remoteUpdatedAt).toBe('T2');
    expect(useOnboardingStore.getState().isDirty).toBe(false);
    expect(bg.settings.preferencesChangedElsewhere).toBe(STALE_MESSAGE);
  });

  test('dirty local data is stale on load when the base does not match the server row', async () => {
    respond = (call) => {
      if (call.table === 'profiles' && call.action === 'select') return profileSelect();
      if (call.table === 'preferences' && call.action === 'select') {
        return { data: remoteRow('T2'), error: null };
      }
      return { data: null, error: { message: `unexpected ${call.table} ${call.action}` } };
    };
    resetStore({
      remoteUpdatedAt: 'T1',
      allergens: [],
      dietTags: [],
      spiceRack: [],
      isDirty: true,
      prefsSynced: false,
      remoteReconciled: false,
    });

    await renderHook(() => useAuthenticatedPreferences(), { wrapper: createWrapper() });

    await waitFor(() => {
      expect(useOnboardingStore.getState().allergens).toEqual(['Peanuts']);
    });
    expect(useOnboardingStore.getState().dietTags).toEqual(['vegan']);
    expect(useOnboardingStore.getState().spiceRack).toEqual(['cumin']);
    expect(useOnboardingStore.getState().remoteUpdatedAt).toBe('T2');
    expect(useOnboardingStore.getState().remoteReconciled).toBe(true);
    expect(useOnboardingStore.getState().isDirty).toBe(false);
    expect(useOnboardingStore.getState().preferencesStaleNotice).toBe(true);
    expect(callsFor('preferences', 'update')).toHaveLength(0);
    expect(callsFor('preferences', 'insert')).toHaveLength(0);
  });

  test('matching base keeps dirty local allergens, diet, and spice rack', async () => {
    respond = (call) => {
      if (call.table === 'profiles' && call.action === 'select') return profileSelect();
      if (call.table === 'preferences' && call.action === 'select') {
        return { data: remoteRow('T1'), error: null };
      }
      return { data: null, error: { message: `unexpected ${call.table} ${call.action}` } };
    };
    resetStore({
      remoteUpdatedAt: 'T1',
      allergens: ['Milk'],
      dietTags: ['keto'],
      spiceRack: ['paprika'],
      isDirty: true,
      prefsSynced: false,
      remoteReconciled: false,
    });

    await renderHook(() => useAuthenticatedPreferences(), { wrapper: createWrapper() });

    await waitFor(() => {
      expect(useOnboardingStore.getState().remoteReconciled).toBe(true);
    });
    expect(useOnboardingStore.getState().allergens).toEqual(['Milk']);
    expect(useOnboardingStore.getState().dietTags).toEqual(['keto']);
    expect(useOnboardingStore.getState().spiceRack).toEqual(['paprika']);
    expect(useOnboardingStore.getState().remoteUpdatedAt).toBe('T1');
    expect(useOnboardingStore.getState().isDirty).toBe(true);
  });

  test('insert without a base treats a unique violation as stale', async () => {
    respond = (call) => {
      if (call.action === 'insert') {
        return { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint' } };
      }
      if (call.table === 'preferences' && call.action === 'select') {
        return { data: remoteRow('T9'), error: null };
      }
      return { data: null, error: { message: `unexpected ${call.table} ${call.action}` } };
    };
    resetStore({
      remoteReconciled: true,
      remoteUpdatedAt: null,
      allergens: [],
      isDirty: true,
      prefsSynced: false,
      completed: false,
    });

    const sync = await renderHook(() => usePreferencesSync(), { wrapper: createWrapper() });
    let outcome: Awaited<ReturnType<typeof sync.result.current.syncNow>> | undefined;
    await act(async () => {
      outcome = await sync.result.current.syncNow();
    });

    expect(callsFor('preferences', 'insert')).toHaveLength(1);
    expect(callsFor('preferences', 'update')).toHaveLength(0);
    expect(callsFor('preferences', 'select')).toHaveLength(1);
    expect(outcome).toEqual({ outcome: 'stale', message: STALE_MESSAGE });
    expect(useOnboardingStore.getState().allergens).toEqual(['Peanuts']);
    expect(useOnboardingStore.getState().dietTags).toEqual(['vegan']);
    expect(useOnboardingStore.getState().spiceRack).toEqual(['cumin']);
    expect(useOnboardingStore.getState().remoteUpdatedAt).toBe('T9');
    expect(useOnboardingStore.getState().isDirty).toBe(false);
  });

  test('sends a microsecond base unchanged', async () => {
    const base = '2026-10-12T18:51:00.123456+00:00';
    const next = '2026-10-12T18:51:05.654321+00:00';
    respond = (call) => {
      if (call.table === 'preferences' && call.action === 'update') {
        return { data: [{ updated_at: next }], error: null };
      }
      if (call.table === 'profiles' && call.action === 'update') {
        return { data: null, error: null };
      }
      return { data: null, error: { message: `unexpected ${call.table} ${call.action}` } };
    };
    resetStore({
      remoteReconciled: true,
      remoteUpdatedAt: base,
      allergens: ['Milk'],
      isDirty: true,
      prefsSynced: false,
      completed: false,
    });

    const sync = await renderHook(() => usePreferencesSync(), { wrapper: createWrapper() });
    await act(async () => {
      await sync.result.current.syncNow();
    });

    const update = callsFor('preferences', 'update');
    expect(update).toHaveLength(1);
    expect(filterValue(update[0], 'updated_at')).toBe(base);
    expect(filterValue(update[0], 'updated_at')).not.toBe(new Date(base).toISOString());
    expect(useOnboardingStore.getState().remoteUpdatedAt).toBe(next);
  });

  test('two mounted sync hooks share one compare-and-swap', async () => {
    respond = (call) => {
      if (call.table === 'preferences' && call.action === 'update') {
        return { data: [{ updated_at: 'T2' }], error: null };
      }
      if (call.table === 'profiles' && call.action === 'update') {
        return { data: null, error: null };
      }
      return { data: null, error: { message: `unexpected ${call.table} ${call.action}` } };
    };
    resetStore({
      remoteReconciled: true,
      remoteUpdatedAt: 'T1',
      allergens: ['Milk'],
      isDirty: true,
      prefsSynced: false,
      completed: false,
    });

    const first = await renderHook(() => usePreferencesSync(), { wrapper: createWrapper() });
    const second = await renderHook(() => usePreferencesSync(), { wrapper: createWrapper() });
    await act(async () => {
      await Promise.all([first.result.current.syncNow(), second.result.current.syncNow()]);
    });

    expect(callsFor('preferences', 'update')).toHaveLength(1);
    expect(filterValue(callsFor('preferences', 'update')[0], 'updated_at')).toBe('T1');
    expect(useOnboardingStore.getState().remoteUpdatedAt).toBe('T2');
    expect(useOnboardingStore.getState().prefsSynced).toBe(true);
  });

  test('an unreconciled save reloads and does not write empty drafts', async () => {
    respond = (call) => {
      if (call.table === 'profiles' && call.action === 'select') return profileSelect();
      if (call.table === 'preferences' && call.action === 'select') {
        return { data: remoteRow('T2'), error: null };
      }
      return { data: null, error: { message: `unexpected ${call.table} ${call.action}` } };
    };
    resetStore({
      remoteReconciled: false,
      preferencesLoadFailed: true,
      remoteUpdatedAt: null,
      allergens: [],
      dietTags: [],
      spiceRack: [],
      isDirty: true,
      prefsSynced: false,
      completed: true,
    });

    const sync = await renderHook(() => usePreferencesSync(), { wrapper: createWrapper() });
    let outcome: Awaited<ReturnType<typeof sync.result.current.syncNow>> | undefined;
    await act(async () => {
      outcome = await sync.result.current.syncNow();
    });

    expect(outcome).toEqual({ outcome: 'stale', message: STALE_MESSAGE });
    expect(useOnboardingStore.getState().allergens).toEqual(['Peanuts']);
    expect(useOnboardingStore.getState().dietTags).toEqual(['vegan']);
    expect(useOnboardingStore.getState().spiceRack).toEqual(['cumin']);
    expect(callsFor('preferences', 'update')).toHaveLength(0);
    expect(callsFor('preferences', 'insert')).toHaveLength(0);
    expect(callsFor('profiles', 'update')).toHaveLength(0);
  });

  test('Settings shows the conflict message and keeps the server row', async () => {
    respond = (call) => {
      if (call.table === 'preferences' && call.action === 'update') {
        return { data: [], error: null };
      }
      if (call.table === 'preferences' && call.action === 'select') {
        return { data: remoteRow('T2'), error: null };
      }
      return { data: null, error: { message: `unexpected ${call.table} ${call.action}` } };
    };
    resetStore({
      remoteReconciled: true,
      remoteUpdatedAt: 'T1',
      allergens: ['Milk'],
      dietTags: [],
      spiceRack: [],
      isDirty: false,
      prefsSynced: true,
      completed: false,
    });

    const client = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    await render(
      <QueryClientProvider client={client}>
        <SafeAreaProvider initialMetrics={initialMetrics}>
          <ThemeProvider>
            <SettingsScreen />
          </ThemeProvider>
        </SafeAreaProvider>
      </QueryClientProvider>,
    );

    await fireEvent.press(screen.getByText('Save preferences'));

    expect(await screen.findByText(STALE_MESSAGE)).toBeTruthy();
    expect(screen.queryByText(bg.settings.preferencesSaved)).toBeNull();
    expect(useOnboardingStore.getState().allergens).toEqual(['Peanuts']);
    expect(useOnboardingStore.getState().dietTags).toEqual(['vegan']);
    expect(useOnboardingStore.getState().spiceRack).toEqual(['cumin']);
    expect(useOnboardingStore.getState().remoteUpdatedAt).toBe('T2');
    expect(callsFor('preferences', 'update')).toHaveLength(1);
    expect(callsFor('preferences', 'insert')).toHaveLength(0);
  });

  test('Settings shows the conflict message after a stale load without saving', async () => {
    resetStore({
      remoteReconciled: true,
      remoteUpdatedAt: 'T2',
      allergens: ['Peanuts'],
      dietTags: ['vegan'],
      spiceRack: ['cumin'],
      preferencesStaleNotice: true,
      isDirty: false,
      prefsSynced: true,
      completed: false,
    });

    const client = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    await render(
      <QueryClientProvider client={client}>
        <SafeAreaProvider initialMetrics={initialMetrics}>
          <ThemeProvider>
            <SettingsScreen />
          </ThemeProvider>
        </SafeAreaProvider>
      </QueryClientProvider>,
    );

    expect(screen.getByText(STALE_MESSAGE)).toBeTruthy();
    expect(callsFor('preferences', 'update')).toHaveLength(0);
    expect(callsFor('preferences', 'insert')).toHaveLength(0);
  });
});
