import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import type { RootStackParamList } from '@/app/navigation/types';
import { MealPreferencesSelector } from '@/features/preferences/components/MealPreferencesSelector';
import { bg } from '@/shared/i18n/strings';
import { useOnboardingStore } from '@/shared/storage/onboardingStore';
import { spacing } from '@/shared/theme/spacing';
import { AppText } from '@/shared/ui/AppText';
import { Chip } from '@/shared/ui/Chip';
import { Input } from '@/shared/ui/Input';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';
import { ProgressBar } from '@/shared/ui/ProgressBar';
import { Screen } from '@/shared/ui/Screen';

type Props = NativeStackScreenProps<RootStackParamList, 'OnboardingDiet'>;

const dietOptions = [
  { id: 'vegetarian', label: 'Vegetarian', icon: '🥬' },
  { id: 'vegan', label: 'Vegan', icon: '🌱' },
  { id: 'keto', label: 'Keto', icon: '🥑' },
  { id: 'gluten_free', label: 'Gluten-free', icon: '🌾' },
  { id: 'mediterranean', label: 'Mediterranean', icon: '🫒' },
] as const;

export function OnboardingDietScreen({ navigation }: Props) {
  const dietTags = useOnboardingStore((s) => s.dietTags);
  const setDietTags = useOnboardingStore((s) => s.setDietTags);
  const allergens = useOnboardingStore((s) => s.allergens);
  const setAllergens = useOnboardingStore((s) => s.setAllergens);
  const mealPreferences = useOnboardingStore((s) => s.mealPreferences);
  const setMealPreferences = useOnboardingStore((s) => s.setMealPreferences);

  const allergenText = allergens.join(', ');

  function toggleDiet(id: string) {
    setDietTags(dietTags.includes(id) ? dietTags.filter((x) => x !== id) : [...dietTags, id]);
  }

  return (
    <Screen scroll padded edges={['top', 'left', 'right', 'bottom']}>
      <View style={styles.pad}>
        <ProgressBar step={3} total={4} />
        <AppText variant="caption">{bg.onboarding.step} 3/4</AppText>
        <AppText variant="title">{bg.onboarding.dietTitle}</AppText>
        <AppText variant="muted">{bg.onboarding.dietSub}</AppText>

        <AppText variant="label">{bg.onboarding.dietChips}</AppText>
        <View style={styles.chips}>
          {dietOptions.map((d) => (
            <Chip
              key={d.id}
              label={d.label}
              icon={d.icon}
              selected={dietTags.includes(d.id)}
              onPress={() => toggleDiet(d.id)}
            />
          ))}
        </View>

        <MealPreferencesSelector value={mealPreferences} onChange={setMealPreferences} />

        <Input
          label={bg.onboarding.allergens}
          value={allergenText}
          onChangeText={(text) =>
            setAllergens(
              text
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean),
            )
          }
          placeholder={bg.onboarding.allergensPlaceholder}
        />

        <PrimaryButton title={bg.onboarding.review} variant="brass" onPress={() => navigation.navigate('OnboardingDone')} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pad: { paddingVertical: spacing.xl, gap: spacing.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
