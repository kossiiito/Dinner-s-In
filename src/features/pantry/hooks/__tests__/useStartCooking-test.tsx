import { act, renderHook, waitFor } from '@testing-library/react-native';

import { useFamilySelectionStore } from '@/features/family/state/familySelectionStore';
import { useStartCooking } from '@/features/pantry/hooks/useStartCooking';
import { usePantryStore } from '@/features/pantry/state/pantryStore';
import { bg } from '@/shared/i18n/strings';
import { useOnboardingStore } from '@/shared/storage/onboardingStore';
import { showAppDialog } from '@/shared/ui/dialog/showAppDialog';
import { supabaseRpc } from '@/test/mocks/supabase';

jest.mock('expo-crypto', () => ({
  randomUUID: () => '11111111-1111-4111-8111-111111111111',
}));

const mockUpdateItemAndSync = jest.fn();
const mockRemoveItemAndSync = jest.fn();
const mockHousehold = {
  profiles: [] as Array<{ id: string; allergies: string[] }>,
  isLoading: false,
  error: null as Error | null,
};

jest.mock('@/shared/ui/dialog/showAppDialog', () => ({
  showAppDialog: jest.fn(),
}));

jest.mock('@/features/pantry/hooks/usePantrySync', () => ({
  usePantrySyncController: () => ({
    updateItemAndSync: mockUpdateItemAndSync,
    removeItemAndSync: mockRemoveItemAndSync,
  }),
}));

jest.mock('@/features/nutrition/hooks/useNutritionLogs', () => ({
  useNutritionLogs: () => ({ addFromFavorite: jest.fn(), userId: null }),
}));

jest.mock('@/features/auth/hooks/useAuthSession', () => ({
  useAuthSession: () => ({ userId: 'user-1', isLoading: false }),
}));

jest.mock('@/features/family/state/useHouseholdProfiles', () => ({
  useHouseholdProfiles: () => mockHousehold,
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

const showAppDialogMock = showAppDialog as jest.MockedFunction<typeof showAppDialog>;

describe('useStartCooking allergen gate', () => {
  beforeEach(() => {
    mockUpdateItemAndSync.mockReset();
    mockRemoveItemAndSync.mockReset();
    showAppDialogMock.mockClear();
    mockHousehold.profiles = [];
    mockHousehold.isLoading = false;
    mockHousehold.error = null;
    useOnboardingStore.setState({ allergens: [], preferencesLoadFailed: false });
    useFamilySelectionStore.setState({ activeProfileIds: [], activeShareId: null });
    usePantryStore.setState({ items: [] });
    supabaseRpc.mockClear();
  });

  test('blocks a favorite whose only dairy mention is in the steps', async () => {
    useOnboardingStore.setState({ allergens: ['Dairy'] });
    const { result } = await renderHook(() => useStartCooking());
    await act(async () => {});

    await act(async () => {
      result.current.startCooking([{ name: 'Pasta', amount: 200, unit: 'g' }], {
        id: 'favorite-1',
        title: 'Tomato pasta',
        steps: ['Top with grated parmesan'],
      });
    });

    expect(showAppDialogMock).toHaveBeenCalledWith(
      expect.objectContaining({ message: bg.suggestions.allergenWarningBody }),
    );
    expect(mockUpdateItemAndSync).not.toHaveBeenCalled();
    expect(mockRemoveItemAndSync).not.toHaveBeenCalled();
  });

  test('blocks a recipe that conflicts with an active profile allergen', async () => {
    mockHousehold.profiles = [{ id: 'child-1', allergies: ['Peanuts'] }];
    useFamilySelectionStore.setState({ activeProfileIds: ['child-1'] });
    const { result } = await renderHook(() => useStartCooking());
    await act(async () => {});

    await act(async () => {
      result.current.startCooking([{ name: 'Noodles', amount: 1, unit: 'count' }], {
        title: 'Peanut noodles',
        steps: ['Boil the noodles.'],
      });
    });

    expect(showAppDialogMock).toHaveBeenCalledWith(
      expect.objectContaining({ message: bg.suggestions.allergenWarningBody }),
    );
    expect(mockUpdateItemAndSync).not.toHaveBeenCalled();
    expect(mockRemoveItemAndSync).not.toHaveBeenCalled();
  });

  test('blocks while selected profiles fail to load', async () => {
    mockHousehold.error = new Error('profiles unavailable');
    useFamilySelectionStore.setState({ activeProfileIds: ['child-1'] });
    const { result } = await renderHook(() => useStartCooking());
    await act(async () => {});

    await act(async () => {
      result.current.startCooking([{ name: 'Rice', amount: 1, unit: 'count' }], {
        title: 'Steamed rice',
        steps: ['Steam the rice.'],
      });
    });

    expect(showAppDialogMock).toHaveBeenCalledWith(
      expect.objectContaining({ message: bg.suggestions.restrictionsNotReady }),
    );
    expect(mockUpdateItemAndSync).not.toHaveBeenCalled();
    expect(mockRemoveItemAndSync).not.toHaveBeenCalled();
  });
});

const POOL_RECIPE_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const POOL_SESSION_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function confirmCooking(): void {
  const dialog = showAppDialogMock.mock.calls.at(-1)?.[0] as {
    actions?: Array<{ tone?: string; onPress?: () => void }>;
  };
  const confirm = dialog?.actions?.find((action) => action.tone === 'primary');
  if (!confirm?.onPress) throw new Error('missing confirm');
  confirm.onPress();
}

function cookingEvents(): string[] {
  const events: string[] = [];
  for (const call of supabaseRpc.mock.calls) {
    if (call[0] !== 'record_recipe_interaction') continue;
    const event = call[1]?.p_event;
    if (typeof event === 'string') events.push(event);
  }
  return events;
}

describe('useStartCooking pool events', () => {
  beforeEach(() => {
    mockUpdateItemAndSync.mockReset();
    mockUpdateItemAndSync.mockResolvedValue(undefined);
    mockRemoveItemAndSync.mockReset();
    showAppDialogMock.mockClear();
    supabaseRpc.mockClear();
    useOnboardingStore.setState({ allergens: [], preferencesLoadFailed: false });
    useFamilySelectionStore.setState({ activeProfileIds: [], activeShareId: null });
    usePantryStore.setState({
      items: [{ id: 'pasta', name: 'Pasta', quantity: 200, unit: 'g' }],
    });
  });

  test('does not send events for a recipe without poolRecipeId', async () => {
    const { result } = await renderHook(() => useStartCooking());
    await act(async () => {});

    await act(async () => {
      result.current.startCooking([{ name: 'Pasta', amount: 50, unit: 'g' }], {
        id: 'recipe-1',
        title: 'Tomato pasta',
        steps: ['Boil the pasta.'],
      });
    });
    await act(async () => {
      confirmCooking();
    });

    await waitFor(() => expect(mockUpdateItemAndSync).toHaveBeenCalled());
    expect(supabaseRpc).not.toHaveBeenCalled();
  });

  test('sends started_cooking on confirm and cooked after a pantry deduction', async () => {
    const { result } = await renderHook(() => useStartCooking());
    await act(async () => {});

    await act(async () => {
      result.current.startCooking([{ name: 'Pasta', amount: 50, unit: 'g' }], {
        id: 'recipe-1',
        title: 'Tomato pasta',
        steps: ['Boil the pasta.'],
        poolRecipeId: POOL_RECIPE_ID,
        sessionId: POOL_SESSION_ID,
      });
    });
    await act(async () => {
      confirmCooking();
    });

    await waitFor(() => expect(cookingEvents()).toEqual(['started_cooking', 'cooked']));
    const cooked = supabaseRpc.mock.calls.find((call) => call[1]?.p_event === 'cooked');
    expect(cooked?.[1]).toEqual(
      expect.objectContaining({
        p_recipe_id: POOL_RECIPE_ID,
        p_session_id: POOL_SESSION_ID,
        p_client_event_id: '11111111-1111-4111-8111-111111111111',
      }),
    );
  });

  test('reports a failed sync and does not send cooked when every deduction fails', async () => {
    mockUpdateItemAndSync.mockRejectedValue(new Error('offline'));
    const { result } = await renderHook(() => useStartCooking());
    await act(async () => {});

    await act(async () => {
      result.current.startCooking([{ name: 'Pasta', amount: 50, unit: 'g' }], {
        title: 'Tomato pasta',
        steps: ['Boil the pasta.'],
        poolRecipeId: POOL_RECIPE_ID,
      });
    });
    await act(async () => {
      confirmCooking();
    });

    await waitFor(() =>
      expect(showAppDialogMock).toHaveBeenLastCalledWith(
        expect.objectContaining({ message: bg.suggestions.startCookingSyncFailed }),
      ),
    );
    expect(cookingEvents()).toEqual(['started_cooking']);
  });

  test('names the items that failed to sync and counts only the real deductions', async () => {
    usePantryStore.setState({
      items: [
        { id: 'pasta', name: 'Pasta', quantity: 200, unit: 'g' },
        { id: 'rice', name: 'Rice', quantity: 500, unit: 'g' },
      ],
    });
    mockUpdateItemAndSync.mockImplementation(async (id: string) => {
      if (id === 'pasta') throw new Error('offline');
    });
    const { result } = await renderHook(() => useStartCooking());
    await act(async () => {});

    await act(async () => {
      result.current.startCooking(
        [
          { name: 'Pasta', amount: 50, unit: 'g' },
          { name: 'Rice', amount: 100, unit: 'g' },
        ],
        { title: 'Pasta and rice', steps: ['Cook.'], poolRecipeId: POOL_RECIPE_ID },
      );
    });
    await act(async () => {
      confirmCooking();
    });

    await waitFor(() =>
      expect(showAppDialogMock).toHaveBeenLastCalledWith(
        expect.objectContaining({
          message: bg.suggestions.startCookingSyncPartial
            .replace('{count}', '1')
            .replace('{names}', 'Pasta'),
        }),
      ),
    );
    expect(cookingEvents()).toEqual(['started_cooking', 'cooked']);
  });

  test('does not send cooked when nothing is deducted', async () => {
    usePantryStore.setState({ items: [] });
    const { result } = await renderHook(() => useStartCooking());
    await act(async () => {});

    await act(async () => {
      result.current.startCooking([{ name: 'Pasta', amount: 50, unit: 'g' }], {
        title: 'Tomato pasta',
        steps: ['Boil the pasta.'],
        poolRecipeId: POOL_RECIPE_ID,
      });
    });
    await act(async () => {
      confirmCooking();
    });

    await waitFor(() => expect(cookingEvents()).toEqual(['started_cooking']));
  });
});

function confirmActions(): Array<() => void> {
  const confirms: Array<() => void> = [];
  for (const [options] of showAppDialogMock.mock.calls) {
    const confirm = options.actions?.find((action) => action.tone === 'primary')?.onPress;
    if (confirm) confirms.push(confirm);
  }
  return confirms;
}

describe('useStartCooking completion (cook mode Done)', () => {
  beforeEach(() => {
    mockUpdateItemAndSync.mockReset();
    mockUpdateItemAndSync.mockResolvedValue(undefined);
    mockRemoveItemAndSync.mockReset();
    showAppDialogMock.mockClear();
    supabaseRpc.mockClear();
    useOnboardingStore.setState({ allergens: [], preferencesLoadFailed: false });
    useFamilySelectionStore.setState({ activeProfileIds: [], activeShareId: null });
    usePantryStore.setState({
      items: [{ id: 'pasta', name: 'Pasta', quantity: 200, unit: 'g' }],
    });
  });

  test('calls onFinished once after a deduction', async () => {
    const onFinished = jest.fn();
    const { result } = await renderHook(() => useStartCooking());
    await act(async () => {});

    await act(async () => {
      result.current.startCooking(
        [{ name: 'Pasta', amount: 50, unit: 'g' }],
        { title: 'Tomato pasta', steps: ['Boil the pasta.'] },
        { onFinished },
      );
    });
    await act(async () => {
      confirmCooking();
    });

    await waitFor(() => expect(onFinished).toHaveBeenCalledTimes(1));
  });

  test('calls onFinished when nothing in the pantry matched, without recording the meal', async () => {
    const onFinished = jest.fn();
    usePantryStore.setState({ items: [] });
    const { result } = await renderHook(() => useStartCooking());
    await act(async () => {});

    await act(async () => {
      result.current.startCooking(
        [{ name: 'Pasta', amount: 50, unit: 'g' }],
        { title: 'Tomato pasta', steps: ['Boil the pasta.'], poolRecipeId: POOL_RECIPE_ID },
        { onFinished },
      );
    });
    await act(async () => {
      confirmCooking();
    });

    await waitFor(() => expect(onFinished).toHaveBeenCalledTimes(1));
    expect(cookingEvents()).toEqual(['started_cooking']);
  });

  test('does not call onFinished when every deduction fails, so Done can be retried', async () => {
    const onFinished = jest.fn();
    const { result } = await renderHook(() => useStartCooking());
    await act(async () => {});

    mockUpdateItemAndSync.mockRejectedValue(new Error('offline'));
    await act(async () => {
      result.current.startCooking(
        [{ name: 'Pasta', amount: 50, unit: 'g' }],
        { title: 'Tomato pasta', steps: ['Boil the pasta.'] },
        { onFinished },
      );
    });
    await act(async () => {
      confirmCooking();
    });
    await waitFor(() =>
      expect(showAppDialogMock).toHaveBeenLastCalledWith(
        expect.objectContaining({ message: bg.suggestions.startCookingSyncFailed }),
      ),
    );
    expect(onFinished).not.toHaveBeenCalled();
  });

  test('ignores a second confirm while a deduction is still running', async () => {
    let release: () => void = () => undefined;
    mockUpdateItemAndSync.mockImplementation(
      () => new Promise<void>((resolve) => {
        release = resolve;
      }),
    );
    const onFinished = jest.fn();
    const { result } = await renderHook(() => useStartCooking());
    await act(async () => {});

    const recipe = { title: 'Tomato pasta', steps: ['Boil the pasta.'] };
    const ingredients = [{ name: 'Pasta', amount: 50, unit: 'g' }];
    await act(async () => {
      result.current.startCooking(ingredients, recipe, { onFinished });
      result.current.startCooking(ingredients, recipe, { onFinished });
    });
    const [first, second] = confirmActions();
    await act(async () => {
      first?.();
      second?.();
    });
    await act(async () => {
      release();
    });

    await waitFor(() => expect(onFinished).toHaveBeenCalledTimes(1));
    expect(mockUpdateItemAndSync).toHaveBeenCalledTimes(1);
  });
});
