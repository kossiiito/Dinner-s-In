import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Screen } from '@/shared/ui/Screen';
import { AppText } from '@/shared/ui/AppText';

export function ShoppingPlaceholderScreen() {
  return (
    <Screen scroll>
      <View style={styles.pad}>
        <AppText variant="title">Shopping list</AppText>
        <AppText variant="muted">CRUD will bind to `shopping_items` with optimistic React Query mutations.</AppText>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pad: { padding: 16, gap: 8 },
});
