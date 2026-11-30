import { screen } from '@testing-library/react-native';
import React from 'react';

import { DinnerShareScreen } from '@/features/family/screens/DinnerShareScreen';
import { FamilyProfilesScreen } from '@/features/family/screens/FamilyProfilesScreen';
import { FamilyScreen } from '@/features/family/screens/FamilyScreen';
import { bg } from '@/shared/i18n/strings';
import { renderWithTheme } from '@/test/renderWithTheme';

let mockAuth: { userId: string | undefined; isLoading: boolean } = { userId: undefined, isLoading: true };

jest.mock('@/features/auth/hooks/useAuthSession', () => ({
  useAuthSession: () => mockAuth,
}));

// While auth resolves the real queries are disabled, so they report not loading and no data.
jest.mock('@/features/family/state/useHouseholdProfiles', () => ({
  useHouseholdProfiles: () => ({
    profiles: [],
    isLoading: false,
    error: null,
    refetch: jest.fn(async () => undefined),
    createProfile: jest.fn(),
    updateProfile: jest.fn(),
    deleteProfile: jest.fn(),
    isSaving: false,
  }),
}));

jest.mock('@/features/family/state/useDinnerShare', () => ({
  useDinnerShare: () => ({
    activeShareId: null,
    isLoadingActive: false,
    activeShareError: null,
    summary: null,
    summaryError: null,
    createShare: jest.fn(),
    isCreating: false,
    joinShare: jest.fn(),
    isJoining: false,
    leaveShare: jest.fn(),
    endShare: jest.fn(),
    isLeavingOrEnding: false,
    attachProfile: jest.fn(),
    detachProfile: jest.fn(),
    refetch: jest.fn(async () => undefined),
  }),
}));

jest.mock('@/services/billing', () => ({
  getBillingService: () => ({ getPlanTier: async () => 'free' }),
}));

jest.mock('@/shared/ui/useFloatingTabBarInset', () => ({
  useFloatingTabBarInset: () => 0,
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

const navigation = { navigate: jest.fn(), getParent: () => undefined } as never;

const screens = [
  ['FamilyScreen', () => <FamilyScreen navigation={navigation} route={{ key: 'Family', name: 'Family' } as never} />],
  [
    'FamilyProfilesScreen',
    () => <FamilyProfilesScreen navigation={navigation} route={{ key: 'Profiles', name: 'FamilyProfiles' } as never} />,
  ],
  [
    'DinnerShareScreen',
    () => <DinnerShareScreen navigation={navigation} route={{ key: 'Share', name: 'DinnerShare' } as never} />,
  ],
] as const;

describe.each(screens)('%s sign-in message', (_name, renderScreen) => {
  afterEach(() => {
    mockAuth = { userId: undefined, isLoading: true };
  });

  test('stays quiet while the session is still loading', async () => {
    mockAuth = { userId: undefined, isLoading: true };
    await renderWithTheme(renderScreen());

    expect(screen.queryByText(bg.family.signIn)).toBeNull();
  });

  test('asks to sign in once auth resolved to signed out', async () => {
    mockAuth = { userId: undefined, isLoading: false };
    await renderWithTheme(renderScreen());

    expect(screen.getByText(bg.family.signIn)).toBeTruthy();
  });
});

describe('FamilyScreen profile list', () => {
  test('does not claim there are no profiles while auth is loading', async () => {
    mockAuth = { userId: undefined, isLoading: true };
    await renderWithTheme(screens[0][1]());

    expect(screen.queryByText(bg.family.noProfiles)).toBeNull();
  });
});
