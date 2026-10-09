import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React from 'react';

import type { RootStackParamList } from '@/app/navigation/types';
import { OnboardingFrame } from '@/features/onboarding/components/OnboardingFrame';
import { OnboardingHero } from '@/features/onboarding/components/OnboardingHero';
import { bg } from '@/shared/i18n/strings';
import { useOnboardingStore } from '@/shared/storage/onboardingStore';
import { AppText } from '@/shared/ui/AppText';
import { Input } from '@/shared/ui/Input';

type Props = NativeStackScreenProps<RootStackParamList, 'OnboardingWelcome'>;

export function OnboardingWelcomeScreen({ navigation }: Props) {
  const displayName = useOnboardingStore((s) => s.displayName);
  const setDisplayName = useOnboardingStore((s) => s.setDisplayName);
  const name = displayName.trim();

  function continueNext() {
    if (!name) return;
    setDisplayName(name);
    navigation.navigate('OnboardingGoals');
  }

  return (
    <OnboardingFrame
      step={1}
      avoidKeyboard
      ctaTitle={bg.onboarding.continue}
      ctaDisabled={!name}
      onContinue={continueNext}
      footerNote={bg.onboarding.welcomeSub}
    >
      <OnboardingHero size={180} />
      <AppText variant="title" style={{ textAlign: 'center' }}>
        {bg.onboarding.welcomeTitle}
      </AppText>
      <Input
        value={displayName}
        onChangeText={setDisplayName}
        placeholder={bg.onboarding.namePlaceholder}
        accessibilityLabel={bg.onboarding.namePlaceholder}
        maxLength={40}
        autoCapitalize="words"
        autoCorrect={false}
        textContentType="givenName"
        autoComplete="name"
        returnKeyType="done"
        onSubmitEditing={continueNext}
      />
    </OnboardingFrame>
  );
}
