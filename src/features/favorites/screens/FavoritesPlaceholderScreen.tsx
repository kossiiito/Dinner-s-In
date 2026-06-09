import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Screen } from '@/shared/ui/Screen';
import { AppText } from '@/shared/ui/AppText';

export function FavoritesPlaceholderScreen() {
  return (
    <Screen scroll>
      <View style={styles.pad}>
        <AppText variant="title">Favorites</AppText>
        <AppText variant="muted">Will read `favorites` joined to cached `recipes` rows.</AppText>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pad: { padding: 16, gap: 8 },
});
