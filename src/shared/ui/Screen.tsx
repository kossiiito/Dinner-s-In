import React from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  RefreshControlProps,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Edge, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { useFloatingTabBarInset } from '@/shared/ui/useFloatingTabBarInset';

type Props = {
  children: React.ReactNode;
  scroll?: boolean;
  padded?: boolean;
  edges?: Edge[];
  // Opt-in for screens with text inputs: lifts content above the keyboard and
  // lets a scroll drag dismiss it.
  keyboard?: boolean;
  // Pull-to-refresh; only applies when `scroll` is set.
  refreshControl?: React.ReactElement<RefreshControlProps>;
};

// Android's top inset ends flush with the status bar, so content needs extra
// clearance. iOS already includes that room under the notch or Dynamic Island.
const EXTRA_TOP_INSET = Platform.OS === 'ios' ? 0 : spacing.xxxl;

export function useScreenTopInset(): number {
  const insets = useSafeAreaInsets();
  return insets.top + EXTRA_TOP_INSET;
}

export function Screen({
  children,
  scroll,
  padded = false,
  edges = ['left', 'right'],
  keyboard = false,
  refreshControl,
}: Props) {
  const { palette } = useAppTheme();
  const screenTopInset = useScreenTopInset();
  const tabInset = useFloatingTabBarInset();
  const bg = { backgroundColor: palette.background };
  const pad = padded ? styles.padded : undefined;

  const hasTop = edges.includes('top');
  const safeAreaEdges = hasTop ? edges.filter((edge) => edge !== 'top') : edges;
  const topInset = hasTop ? { paddingTop: screenTopInset } : undefined;

  const wrap = (content: React.ReactElement) =>
    keyboard ? (
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        {content}
      </KeyboardAvoidingView>
    ) : (
      content
    );

  if (scroll) {
    return (
      <SafeAreaView style={[styles.flex, bg]} edges={safeAreaEdges}>
        {wrap(
          <ScrollView
            contentContainerStyle={[
              styles.scrollContent,
              pad,
              topInset,
              tabInset > 0 ? { paddingBottom: tabInset } : null,
            ]}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode={keyboard ? 'on-drag' : undefined}
            showsVerticalScrollIndicator={false}
            refreshControl={refreshControl}
          >
            {children}
          </ScrollView>,
        )}
      </SafeAreaView>
    );
  }
  return (
    <SafeAreaView style={[styles.flex, bg]} edges={safeAreaEdges}>
      {wrap(<View style={[styles.flex, pad, topInset]}>{children}</View>)}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scrollContent: { paddingBottom: spacing.xxxl, flexGrow: 1 },
  padded: { paddingHorizontal: spacing.lg },
});
