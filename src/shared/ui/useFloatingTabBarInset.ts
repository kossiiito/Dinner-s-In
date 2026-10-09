import { BottomTabBarHeightContext } from '@react-navigation/bottom-tabs';
import { useContext } from 'react';
import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { spacing } from '@/shared/theme/spacing';

/** Height of the floating tab island, excluding the gap under it. */
export const FLOATING_TAB_ISLAND_HEIGHT = 64;

/**
 * Distance from the screen bottom to the island.
 * iOS reports a tall home-indicator inset; pull the island partway into that
 * zone so it sits nearer the indicator. Other platforms use the inset as-is,
 * or a fixed margin when there is none.
 */
export function floatingTabBarBottomOffset(insetBottom: number): number {
  if (insetBottom <= 0) return spacing.xxs;
  if (Platform.OS === 'ios') {
    return Math.max(insetBottom - spacing.lg, spacing.sm);
  }
  return insetBottom + spacing.xxxs;
}

/**
 * Bottom padding that lets the last scroll item clear the floating tab island.
 * Returns 0 outside the tab navigator (auth, onboarding, root modals).
 *
 * paddingBottom: useFloatingTabBarInset()
 */
export function useFloatingTabBarInset(): number {
  const inTabs = useContext(BottomTabBarHeightContext) !== undefined;
  const insets = useSafeAreaInsets();
  if (!inTabs) return 0;
  return floatingTabBarBottomOffset(insets.bottom) + FLOATING_TAB_ISLAND_HEIGHT + spacing.md;
}
