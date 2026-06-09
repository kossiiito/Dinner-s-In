import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Screen } from '@/shared/ui/Screen';
import { AppText } from '@/shared/ui/AppText';

/** Reserved for drag-and-drop weekly planning UI. */
export function PlannerPlaceholderScreen() {
  return (
    <Screen scroll>
      <View style={styles.pad}>
        <AppText variant="title">Planner (coming soon)</AppText>
        <AppText variant="muted">`weekly_plans` table + AI fill will land post-MVP. Premium caps documented in product spec.</AppText>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pad: { padding: 16, gap: 8 },
});
