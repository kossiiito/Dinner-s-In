import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';

type Props = {
  children: React.ReactNode;
  scroll?: boolean;
  padded?: boolean;
};

export function Screen({ children, scroll, padded = false }: Props) {
  const { palette } = useAppTheme();
  const bg = { backgroundColor: palette.background };
  const pad = padded ? styles.padded : undefined;

  if (scroll) {
    return (
      <SafeAreaView style={[styles.flex, bg]} edges={['left', 'right']}>
        <ScrollView contentContainerStyle={[styles.scrollContent, pad]} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      </SafeAreaView>
    );
  }
  return (
    <SafeAreaView style={[styles.flex, bg]} edges={['left', 'right']}>
      <View style={[styles.flex, pad]}>{children}</View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scrollContent: { paddingBottom: spacing.xxxl, flexGrow: 1 },
  padded: { paddingHorizontal: spacing.lg },
});
