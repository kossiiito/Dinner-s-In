import { Ionicons } from '@expo/vector-icons';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import type { RootStackParamList } from '@/app/navigation/types';
import { OnboardingFrame } from '@/features/onboarding/components/OnboardingFrame';
import { OnboardingHero } from '@/features/onboarding/components/OnboardingHero';
import {
  cookingTimeMins,
  labelsForIds,
  labelsForValues,
  ONBOARDING_DIETS,
  ONBOARDING_GOALS,
} from '@/features/onboarding/onboardingOptions';
import { bg } from '@/shared/i18n/strings';
import { useOnboardingStore } from '@/shared/storage/onboardingStore';
import { spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';
import { Card } from '@/shared/ui/Card';

type Props = NativeStackScreenProps<RootStackParamList, 'OnboardingDone'>;

export function OnboardingDoneScreen({ navigation }: Props) {
  const { palette } = useAppTheme();
  const setCompleted = useOnboardingStore((s) => s.setCompleted);
  const displayName = useOnboardingStore((s) => s.displayName);
  const goals = useOnboardingStore((s) => s.goals);
  const dietTags = useOnboardingStore((s) => s.dietTags);
  const allergens = useOnboardingStore((s) => s.allergens);
  const mealPreferences = useOnboardingStore((s) => s.mealPreferences);
  const empty = bg.onboarding.noneSelected;
  const name = displayName.trim();
  const cuisines = mealPreferences.cuisine ?? [];
  const cookingTime = mealPreferences.cooking_time?.[0];

  const rows = [
    name ? `${bg.onboarding.customizedFor} ${name}` : null,
    `${bg.settings.goals}: ${labelsForIds(goals, ONBOARDING_GOALS, empty)}`,
    `${bg.settings.diet}: ${labelsForIds(dietTags, ONBOARDING_DIETS, empty)}`,
    `${bg.settings.allergens}: ${labelsForValues(allergens, empty)}`,
    `${bg.onboarding.cuisine}: ${labelsForValues(cuisines, empty)}`,
    cookingTime ? `${bg.onboarding.maxCookingTime}: ${cookingTimeMins(cookingTime)}` : null,
  ].filter((row): row is string => Boolean(row));

  return (
    <OnboardingFrame
      step={5}
      onBack={() => navigation.goBack()}
      ctaTitle={bg.onboarding.enter}
      onContinue={() => setCompleted(true)}
    >
      <OnboardingHero size={160} />
      <AppText variant="title" style={styles.center}>
        {bg.onboarding.doneTitle}
      </AppText>
      <Card>
        <View style={styles.list}>
          {rows.map((row) => (
            <View key={row} style={styles.row}>
              <Ionicons name="checkmark-circle" size={18} color={palette.primary} />
              <AppText variant="body" style={styles.rowText}>
                {row}
              </AppText>
            </View>
          ))}
        </View>
      </Card>
    </OnboardingFrame>
  );
}

const styles = StyleSheet.create({
  center: { textAlign: 'center' },
  list: { gap: spacing.md },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  rowText: { flex: 1 },
});
