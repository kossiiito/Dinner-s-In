import { act, renderHook } from '@testing-library/react-native';

import { useFamilySelectionStore } from '@/features/family/state/familySelectionStore';
import { useStartCooking } from '@/features/pantry/hooks/useStartCooking';
import { bg } from '@/shared/i18n/strings';
import { useOnboardingStore } from '@/shared/storage/onboardingStore';
import { showAppDialog } from '@/shared/ui/dialog/showAppDialog';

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
