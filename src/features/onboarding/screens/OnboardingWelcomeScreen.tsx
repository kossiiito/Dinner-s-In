import { Ionicons } from '@expo/vector-icons';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import type { RootStackParamList } from '@/app/navigation/types';
import { OnboardingFrame } from '@/features/onboarding/components/OnboardingFrame';
import { OnboardingHero } from '@/features/onboarding/components/OnboardingHero';
import { bg } from '@/shared/i18n/strings';
import { useOnboardingStore } from '@/shared/storage/onboardingStore';
import { spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';
import { Input } from '@/shared/ui/Input';

type Props = NativeStackScreenProps<RootStackParamList, 'OnboardingWelcome'>;

export function OnboardingWelcomeScreen({ navigation }: Props) {
  const { palette, scheme } = useAppTheme();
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
    >
      <View style={styles.group}>
        <OnboardingHero size={160} />
        <AppText variant="title" style={[styles.title, { color: palette.brassText }]}>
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
          style={scheme === 'dark' ? { backgroundColor: palette.card } : undefined}
          trailing={
            <View
              pointerEvents="none"
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              <Ionicons name="sparkles" size={18} color={palette.brassMid} />
            </View>
          }
        />
      </View>
    </OnboardingFrame>
  );
}

const styles = StyleSheet.create({
  group: {
    flexGrow: 1,
    justifyContent: 'center',
    gap: spacing.lg,
  },
  title: { textAlign: 'center' },
});
