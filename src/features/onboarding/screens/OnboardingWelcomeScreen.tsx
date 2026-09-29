import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import type { RootStackParamList } from '@/app/navigation/types';
import { OnboardingHero } from '@/features/onboarding/components/OnboardingHero';
import { bg } from '@/shared/i18n/strings';
import { spacing } from '@/shared/theme/spacing';
import { AppText } from '@/shared/ui/AppText';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';
import { ProgressBar } from '@/shared/ui/ProgressBar';
import { Screen } from '@/shared/ui/Screen';

type Props = NativeStackScreenProps<RootStackParamList, 'OnboardingWelcome'>;

export function OnboardingWelcomeScreen({ navigation }: Props) {
  return (
    <Screen padded edges={['top', 'left', 'right', 'bottom']}>
      <View style={styles.container}>
        <View style={styles.header}>
          <ProgressBar step={1} total={4} />
          <AppText variant="caption">{bg.onboarding.step} 1/4</AppText>
        </View>

        <View style={styles.main}>
          <OnboardingHero />
          <AppText variant="title" style={styles.centered}>
            {bg.onboarding.welcomeTitle}
          </AppText>
          <AppText variant="muted" style={styles.centered}>
            {bg.onboarding.welcomeSub}
          </AppText>
        </View>

        <PrimaryButton
          title={bg.onboarding.continue}
          variant="brass"
          onPress={() => navigation.navigate('OnboardingGoals')}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingVertical: spacing.lg,
    gap: spacing.lg,
  },
  header: { gap: spacing.sm },
  main: {
    flex: 1,
    justifyContent: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
  },
  centered: { textAlign: 'center' },
});
