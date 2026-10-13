import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import type { RootStackParamList } from '@/app/navigation/types';
import { OnboardingFrame } from '@/features/onboarding/components/OnboardingFrame';
import { ONBOARDING_COOKING_GROUP_IDS } from '@/features/onboarding/onboardingOptions';
import { PreferenceChip } from '@/features/preferences/components/MealPreferencesSelector';
import { MEAL_PREFERENCE_GROUPS, toggleMealPreference } from '@/features/preferences/mealPreferences';
import { bg } from '@/shared/i18n/strings';
import { useOnboardingStore } from '@/shared/storage/onboardingStore';
import { spacing } from '@/shared/theme/spacing';
import { AppText } from '@/shared/ui/AppText';

type Props = NativeStackScreenProps<RootStackParamList, 'OnboardingCooking'>;

export function OnboardingCookingScreen({ navigation }: Props) {
  const mealPreferences = useOnboardingStore((s) => s.mealPreferences);
  const setMealPreferences = useOnboardingStore((s) => s.setMealPreferences);

  return (
    <OnboardingFrame
      step={4}
      onBack={() => navigation.goBack()}
      ctaTitle={bg.onboarding.review}
      onContinue={() => navigation.navigate('OnboardingDone')}
    >
      <AppText variant="title">{bg.onboarding.cookingTitle}</AppText>
      <AppText variant="muted">{bg.onboarding.cookingSub}</AppText>

      {ONBOARDING_COOKING_GROUP_IDS.map((groupId) => {
        const group = MEAL_PREFERENCE_GROUPS.find((item) => item.id === groupId);
        if (!group) return null;
        const single = group.mode === 'single';
        return (
          <View key={group.id} style={styles.group}>
            <AppText variant="label">{group.label}</AppText>
            <View
              accessibilityLabel={group.label}
              accessibilityRole={single ? 'radiogroup' : undefined}
              style={styles.chips}
            >
              {group.options.map((option) => (
                <PreferenceChip
                  key={option}
                  label={option}
                  selected={(mealPreferences[group.id] ?? []).includes(option)}
                  accessibilityRole={single ? 'radio' : 'button'}
                  onPress={() =>
                    setMealPreferences(toggleMealPreference(mealPreferences, group.id, option))
                  }
                />
              ))}
            </View>
          </View>
        );
      })}
    </OnboardingFrame>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.sm },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
});
