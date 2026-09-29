import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Edge, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';

type Props = {
  children: React.ReactNode;
  scroll?: boolean;
  padded?: boolean;
  edges?: Edge[];
};

// SafeAreaView's `top` edge only pads exactly up to the OS safe-area boundary,
// which still sits flush against notches / camera cutouts / hole-punches on
// many devices (the boundary itself, not extra breathing room below it). We
// handle the top edge manually so we can add clearance beyond the raw inset.
const EXTRA_TOP_INSET = 16;

export function Screen({ children, scroll, padded = false, edges = ['left', 'right'] }: Props) {
  const { palette } = useAppTheme();
  const insets = useSafeAreaInsets();
  const bg = { backgroundColor: palette.background };
  const pad = padded ? styles.padded : undefined;

  const hasTop = edges.includes('top');
  const safeAreaEdges = hasTop ? edges.filter((edge) => edge !== 'top') : edges;
  const topInset = hasTop ? { paddingTop: insets.top + EXTRA_TOP_INSET } : undefined;

  if (scroll) {
    return (
      <SafeAreaView style={[styles.flex, bg]} edges={safeAreaEdges}>
        <ScrollView
          contentContainerStyle={[styles.scrollContent, pad, topInset]}
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </ScrollView>
      </SafeAreaView>
    );
  }
  return (
    <SafeAreaView style={[styles.flex, bg]} edges={safeAreaEdges}>
      <View style={[styles.flex, pad, topInset]}>{children}</View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scrollContent: { paddingBottom: spacing.xxxl, flexGrow: 1 },
  padded: { paddingHorizontal: spacing.lg },
});
