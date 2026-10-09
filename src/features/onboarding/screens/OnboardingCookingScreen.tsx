import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import type { RootStackParamList } from '@/app/navigation/types';
import { OnboardingFrame } from '@/features/onboarding/components/OnboardingFrame';
import {
  cookingTimeMins,
  ONBOARDING_CUISINES,
  ONBOARDING_MEAL_TYPES,
  ONBOARDING_NUTRITION,
} from '@/features/onboarding/onboardingOptions';
import { CookingTimeSlider } from '@/features/preferences/components/MealPreferencesSelector';
import { toggleMealPreference } from '@/features/preferences/mealPreferences';
import { bg } from '@/shared/i18n/strings';
import { useOnboardingStore } from '@/shared/storage/onboardingStore';
import { spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';
import { Chip } from '@/shared/ui/Chip';

type Props = NativeStackScreenProps<RootStackParamList, 'OnboardingCooking'>;

export function OnboardingCookingScreen({ navigation }: Props) {
  const { palette } = useAppTheme();
  const mealPreferences = useOnboardingStore((s) => s.mealPreferences);
  const setMealPreferences = useOnboardingStore((s) => s.setMealPreferences);
  const cookingTime = mealPreferences.cooking_time?.[0];

  return (
    <OnboardingFrame
      step={4}
      onBack={() => navigation.goBack()}
      ctaTitle={bg.onboarding.review}
      onContinue={() => navigation.navigate('OnboardingDone')}
    >
      <AppText variant="title">{bg.onboarding.cookingTitle}</AppText>
      <AppText variant="muted">{bg.onboarding.cookingSub}</AppText>

      <AppText variant="label">{bg.onboarding.cuisine}</AppText>
      <View style={styles.chips}>
        {ONBOARDING_CUISINES.map((cuisine) => (
          <Chip
            key={cuisine}
            label={cuisine}
            selected={(mealPreferences.cuisine ?? []).includes(cuisine)}
            onPress={() => setMealPreferences(toggleMealPreference(mealPreferences, 'cuisine', cuisine))}
          />
        ))}
      </View>

      <AppText variant="label">{bg.onboarding.mealType}</AppText>
      <View style={styles.chips}>
        {ONBOARDING_MEAL_TYPES.map((meal) => (
          <Chip
            key={meal.label}
            label={meal.label}
            icon={meal.icon}
            selected={(mealPreferences.meal_type ?? []).includes(meal.label)}
            onPress={() => setMealPreferences(toggleMealPreference(mealPreferences, 'meal_type', meal.label))}
          />
        ))}
      </View>

      <AppText variant="label">{bg.onboarding.nutritionFocus}</AppText>
      <View style={styles.chips}>
        {ONBOARDING_NUTRITION.map((focus) => (
          <Chip
            key={focus.label}
            label={focus.label}
            icon={focus.icon}
            selected={(mealPreferences.nutrition_focus ?? []).includes(focus.label)}
            onPress={() =>
              setMealPreferences(toggleMealPreference(mealPreferences, 'nutrition_focus', focus.label))
            }
          />
        ))}
      </View>

      <View style={styles.time}>
        <AppText variant="label">
          {bg.onboarding.maxCookingTime}: {cookingTimeMins(cookingTime)}
        </AppText>
        <CookingTimeSlider
          value={cookingTime}
          surfaceColor={palette.background}
          onChange={(option) => setMealPreferences({ ...mealPreferences, cooking_time: [option] })}
        />
      </View>
    </OnboardingFrame>
  );
}

const styles = StyleSheet.create({
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  time: {
    gap: spacing.lg,
    marginTop: spacing.sm,
  },
});
