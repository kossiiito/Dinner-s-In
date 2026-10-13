import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React from 'react';

import type { RootStackParamList } from '@/app/navigation/types';
import { GoalSelector } from '@/features/onboarding/components/GoalSelector';
import { OnboardingFrame } from '@/features/onboarding/components/OnboardingFrame';
import { bg } from '@/shared/i18n/strings';
import { useOnboardingStore } from '@/shared/storage/onboardingStore';
import { AppText } from '@/shared/ui/AppText';

type Props = NativeStackScreenProps<RootStackParamList, 'OnboardingGoals'>;

export function OnboardingGoalsScreen({ navigation }: Props) {
  const selected = useOnboardingStore((s) => s.goals);
  const setGoals = useOnboardingStore((s) => s.setGoals);

  return (
    <OnboardingFrame
      step={2}
      onBack={() => navigation.goBack()}
      ctaTitle={bg.onboarding.next}
      onContinue={() => navigation.navigate('OnboardingDiet')}
    >
      <AppText variant="title">{bg.onboarding.goalsTitle}</AppText>
      <GoalSelector value={selected} onChange={setGoals} />
    </OnboardingFrame>
  );
}
