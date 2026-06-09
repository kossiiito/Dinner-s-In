import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import type { RootStackParamList } from '@/app/navigation/types';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';
import { Screen } from '@/shared/ui/Screen';
import { AppText } from '@/shared/ui/AppText';
import { useOnboardingStore } from '@/shared/storage/onboardingStore';

type Props = NativeStackScreenProps<RootStackParamList, 'OnboardingDone'>;

export function OnboardingDoneScreen(_props: Props) {
  const setCompleted = useOnboardingStore((s) => s.setCompleted);

  return (
    <Screen scroll>
      <View style={styles.pad}>
        <AppText variant="title">You are ready</AppText>
        <AppText variant="muted">
          Nutrition insights are informational only — not medical advice. Parents: see COPPA notes in Settings before
          enabling accounts for children.
        </AppText>
        <PrimaryButton title="Enter the app" onPress={() => setCompleted(true)} style={styles.btn} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pad: { padding: 24, gap: 12 },
  btn: { marginTop: 16 },
});
