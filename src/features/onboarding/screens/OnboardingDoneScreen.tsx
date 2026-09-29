import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import type { RootStackParamList } from '@/app/navigation/types';
import { OnboardingHero } from '@/features/onboarding/components/OnboardingHero';
import { bg } from '@/shared/i18n/strings';
import { useOnboardingStore } from '@/shared/storage/onboardingStore';
import { spacing } from '@/shared/theme/spacing';
import { AppText } from '@/shared/ui/AppText';
import { Card } from '@/shared/ui/Card';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';
import { ProgressBar } from '@/shared/ui/ProgressBar';
import { Screen } from '@/shared/ui/Screen';

type Props = NativeStackScreenProps<RootStackParamList, 'OnboardingDone'>;

export function OnboardingDoneScreen(_props: Props) {
  const setCompleted = useOnboardingStore((s) => s.setCompleted);
  const goals = useOnboardingStore((s) => s.goals);
  const dietTags = useOnboardingStore((s) => s.dietTags);
  const allergens = useOnboardingStore((s) => s.allergens);

  return (
    <Screen scroll padded edges={['top', 'left', 'right', 'bottom']}>
      <View style={styles.pad}>
        <ProgressBar step={4} total={4} />
        <AppText variant="caption">{bg.onboarding.step} 4/4</AppText>
        <OnboardingHero size={220} />
        <AppText variant="title" style={{ textAlign: 'center' }}>
          {bg.onboarding.doneTitle}
        </AppText>
        <AppText variant="muted" style={{ textAlign: 'center' }}>
          {bg.onboarding.doneSub}
        </AppText>

        <Card>
          <AppText variant="label">
            {bg.settings.goals}: {goals.length || '—'}
          </AppText>
          <AppText variant="muted">
            {bg.settings.diet}: {dietTags.join(', ') || '—'}
          </AppText>
          <AppText variant="muted">
            {bg.settings.allergens}: {allergens.join(', ') || '—'}
          </AppText>
        </Card>

        <PrimaryButton
          title={bg.onboarding.enter}
          variant="brass"
          onPress={() => setCompleted(true)}
          style={styles.btn}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pad: { paddingVertical: spacing.xl, gap: spacing.md },
  btn: { marginTop: spacing.md },
});
