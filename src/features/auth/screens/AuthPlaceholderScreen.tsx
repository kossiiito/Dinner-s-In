import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Screen } from '@/shared/ui/Screen';
import { AppText } from '@/shared/ui/AppText';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';

/** Email / Google / Apple via Supabase Auth — UI shell only in MVP. */
export function AuthPlaceholderScreen() {
  return (
    <Screen scroll>
      <View style={styles.pad}>
        <AppText variant="title">Account</AppText>
        <AppText variant="muted">Wire Supabase Auth: magic link, Google, Apple (iOS). Enable Apple if Google is offered.</AppText>
        <PrimaryButton title="Continue with email (soon)" onPress={() => undefined} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pad: { padding: 16, gap: 12 },
});
