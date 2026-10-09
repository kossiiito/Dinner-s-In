import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import type { RootStackParamList } from '@/app/navigation/types';
import { OnboardingFrame } from '@/features/onboarding/components/OnboardingFrame';
import { ONBOARDING_ALLERGENS, ONBOARDING_DIETS } from '@/features/onboarding/onboardingOptions';
import { bg } from '@/shared/i18n/strings';
import { useOnboardingStore } from '@/shared/storage/onboardingStore';
import { spacing } from '@/shared/theme/spacing';
import { AppText } from '@/shared/ui/AppText';
import { Chip } from '@/shared/ui/Chip';

type Props = NativeStackScreenProps<RootStackParamList, 'OnboardingDiet'>;

export function OnboardingDietScreen({ navigation }: Props) {
  const dietTags = useOnboardingStore((s) => s.dietTags);
  const setDietTags = useOnboardingStore((s) => s.setDietTags);
  const allergens = useOnboardingStore((s) => s.allergens);
  const setAllergens = useOnboardingStore((s) => s.setAllergens);
  const noneSelected = dietTags.length === 0;

  function toggleDiet(id: string) {
    setDietTags(dietTags.includes(id) ? dietTags.filter((tag) => tag !== id) : [...dietTags, id]);
  }

  function allergenSelected(label: string) {
    return allergens.some((item) => item.toLowerCase() === label.toLowerCase());
  }

  function toggleAllergen(label: string) {
    setAllergens(
      allergenSelected(label)
        ? allergens.filter((item) => item.toLowerCase() !== label.toLowerCase())
        : [...allergens, label],
    );
  }

  return (
    <OnboardingFrame
      step={3}
      onBack={() => navigation.goBack()}
      ctaTitle={bg.onboarding.next}
      onContinue={() => navigation.navigate('OnboardingCooking')}
    >
      <AppText variant="title">{bg.onboarding.dietTitle}</AppText>

      <AppText variant="label">{bg.onboarding.dietChips}</AppText>
      <View style={styles.chips}>
        {ONBOARDING_DIETS.map((diet) => (
          <Chip
            key={diet.id}
            label={diet.label}
            icon={diet.icon}
            selected={dietTags.includes(diet.id)}
            onPress={() => toggleDiet(diet.id)}
          />
        ))}
        <Chip
          label={bg.onboarding.dietNone}
          selected={noneSelected}
          onPress={() => setDietTags([])}
        />
      </View>

      <AppText variant="label">{bg.onboarding.commonAllergens}</AppText>
      <View style={styles.chips}>
        {ONBOARDING_ALLERGENS.map((allergen) => (
          <Chip
            key={allergen}
            label={allergen}
            selected={allergenSelected(allergen)}
            onPress={() => toggleAllergen(allergen)}
          />
        ))}
      </View>
      <AppText variant="caption">{bg.onboarding.dietSub}</AppText>
    </OnboardingFrame>
  );
}

const styles = StyleSheet.create({
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
});
