import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAppTheme } from '../theme/ThemeProvider';

type Props = {
  children: React.ReactNode;
  scroll?: boolean;
};

export function Screen({ children, scroll }: Props) {
  const { palette } = useAppTheme();
  const bg = { backgroundColor: palette.background };
  if (scroll) {
    return (
      <SafeAreaView style={[styles.flex, bg]}>
        <ScrollView contentContainerStyle={styles.scrollContent}>{children}</ScrollView>
      </SafeAreaView>
    );
  }
  return <SafeAreaView style={[styles.flex, bg]}>{children}</SafeAreaView>;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scrollContent: { paddingBottom: 32, flexGrow: 1 },
});
