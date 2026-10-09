import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { RootStackParamList } from '@/app/navigation/types';
import { OnboardingFrame } from '@/features/onboarding/components/OnboardingFrame';
import { ONBOARDING_GOALS } from '@/features/onboarding/onboardingOptions';
import { bg } from '@/shared/i18n/strings';
import { useOnboardingStore } from '@/shared/storage/onboardingStore';
import { radius, spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';

type Props = NativeStackScreenProps<RootStackParamList, 'OnboardingGoals'>;

export function OnboardingGoalsScreen({ navigation }: Props) {
  const { palette } = useAppTheme();
  const selected = useOnboardingStore((s) => s.goals);
  const setGoals = useOnboardingStore((s) => s.setGoals);

  function toggle(id: string) {
    setGoals(selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id]);
  }

  return (
    <OnboardingFrame
      step={2}
      onBack={() => navigation.goBack()}
      ctaTitle={bg.onboarding.next}
      onContinue={() => navigation.navigate('OnboardingDiet')}
    >
      <AppText variant="title">{bg.onboarding.goalsTitle}</AppText>
      <AppText variant="muted">{bg.onboarding.goalsSub}</AppText>
      <View style={styles.grid}>
        {ONBOARDING_GOALS.map((goal) => {
          const active = selected.includes(goal.id);
          return (
            <Pressable
              key={goal.id}
              onPress={() => toggle(goal.id)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={goal.label}
              style={({ pressed }) => [
                styles.card,
                {
                  borderColor: active ? palette.primary : palette.border,
                  backgroundColor: active ? palette.primaryMuted : palette.card,
                  borderWidth: active ? 2 : 1,
                  opacity: pressed ? 0.9 : 1,
                  transform: [{ scale: pressed ? 0.98 : 1 }],
                },
              ]}
            >
              <AppText variant="title">{goal.icon}</AppText>
              <AppText variant="label">{goal.label}</AppText>
            </Pressable>
          );
        })}
      </View>
    </OnboardingFrame>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: spacing.md,
  },
  card: {
    width: '48%',
    minHeight: spacing.xxxl * 2 + spacing.xxl,
    borderRadius: radius.lg,
    padding: spacing.md,
    justifyContent: 'center',
    gap: spacing.sm,
  },
});
