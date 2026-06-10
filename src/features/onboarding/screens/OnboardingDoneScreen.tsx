import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import type { RootStackParamList } from '@/app/navigation/types';
import { bg } from '@/shared/i18n/strings';
import { useOnboardingStore } from '@/shared/storage/onboardingStore';
import { spacing } from '@/shared/theme/spacing';
import { Card } from '@/shared/ui/Card';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';
import { ProgressBar } from '@/shared/ui/ProgressBar';
import { Screen } from '@/shared/ui/Screen';
import { AppText } from '@/shared/ui/AppText';

type Props = NativeStackScreenProps<RootStackParamList, 'OnboardingDone'>;

export function OnboardingDoneScreen(_props: Props) {
  const setCompleted = useOnboardingStore((s) => s.setCompleted);
  const goals = useOnboardingStore((s) => s.goals);
  const dietTags = useOnboardingStore((s) => s.dietTags);
  const allergens = useOnboardingStore((s) => s.allergens);

  return (
    <Screen scroll>
      <View style={styles.pad}>
        <ProgressBar step={4} total={4} />
        <AppText variant="caption">{bg.onboarding.step} 4/4</AppText>
        <AppText style={{ fontSize: 56, textAlign: 'center' }}>🎉</AppText>
        <AppText variant="title" style={{ textAlign: 'center' }}>{bg.onboarding.doneTitle}</AppText>
        <AppText variant="muted" style={{ textAlign: 'center' }}>{bg.onboarding.doneSub}</AppText>

        <Card>
          <AppText variant="label">{bg.settings.goals}: {goals.length || '—'}</AppText>
          <AppText variant="muted">Диета: {dietTags.join(', ') || '—'}</AppText>
          <AppText variant="muted">Алергени: {allergens.join(', ') || '—'}</AppText>
        </Card>

        <PrimaryButton
          title={bg.onboarding.enter}
          onPress={() => setCompleted(true)}
          style={styles.btn}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pad: { padding: spacing.xl, gap: spacing.md },
  btn: { marginTop: spacing.md },
});
