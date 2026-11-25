import { act, screen } from '@testing-library/react-native';
import React from 'react';
import { Platform, View } from 'react-native';

import { AppDialogHost } from '@/shared/ui/dialog/AppDialogHost';
import { resetDialogStateForTests, showAppDialog } from '@/shared/ui/dialog/showAppDialog';
import { renderWithTheme } from '@/test/renderWithTheme';

jest.mock('react-native-screens', () => {
  const actual = jest.requireActual('react-native-screens');
  const { View: MockView } = jest.requireActual('react-native');
  return {
    ...actual,
    FullWindowOverlay: ({ children }: { children: React.ReactNode }) => (
      <MockView testID="full-window-overlay">{children}</MockView>
    ),
  };
});

// Reduced motion makes the host show and hide without running animations.
jest.mock('react-native-reanimated', () => {
  const { View: MockView } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: { View: MockView },
    runOnJS: (fn: (...args: unknown[]) => unknown) => fn,
    useAnimatedStyle: () => ({}),
    useReducedMotion: () => true,
    useSharedValue: (initial: number) => ({ value: initial }),
    withTiming: (to: number) => to,
  };
});

describe('AppDialogHost on iOS', () => {
  afterEach(async () => {
    await act(async () => {
      resetDialogStateForTests();
    });
  });

  // A native-stack modal (cook mode, receipt scan, paywall) already presents a
  // view controller, so a React Native Modal opened from the root never shows.
  test('renders the dialog in a full-window overlay that sits above native modals', async () => {
    expect(Platform.OS).toBe('ios');
    await renderWithTheme(
      <View>
        <AppDialogHost />
      </View>,
    );

    await act(async () => {
      showAppDialog({ title: 'Done cooking?' });
    });

    expect(await screen.findByText('Done cooking?')).toBeTruthy();
    expect(screen.getByTestId('full-window-overlay')).toBeTruthy();
  });

  test('renders no overlay while no dialog is open', async () => {
    await renderWithTheme(<AppDialogHost />);
    expect(screen.queryByTestId('full-window-overlay')).toBeNull();
  });
});
