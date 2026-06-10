import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import type { RootStackParamList } from '@/app/navigation/types';
import { bg } from '@/shared/i18n/strings';
import { useOnboardingStore } from '@/shared/storage/onboardingStore';
import { spacing } from '@/shared/theme/spacing';
import { Chip } from '@/shared/ui/Chip';
import { Input } from '@/shared/ui/Input';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';
import { ProgressBar } from '@/shared/ui/ProgressBar';
import { Screen } from '@/shared/ui/Screen';
import { AppText } from '@/shared/ui/AppText';

type Props = NativeStackScreenProps<RootStackParamList, 'OnboardingDiet'>;

const dietOptions = [
  { id: 'vegetarian', label: 'Вегетарианско', icon: '🥬' },
  { id: 'vegan', label: 'Веган', icon: '🌱' },
  { id: 'keto', label: 'Кето', icon: '🥑' },
  { id: 'gluten_free', label: 'Без глутен', icon: '🌾' },
  { id: 'mediterranean', label: 'Средиземноморско', icon: '🫒' },
] as const;

export function OnboardingDietScreen({ navigation }: Props) {
  const dietTags = useOnboardingStore((s) => s.dietTags);
  const setDietTags = useOnboardingStore((s) => s.setDietTags);
  const allergens = useOnboardingStore((s) => s.allergens);
  const setAllergens = useOnboardingStore((s) => s.setAllergens);

  const allergenText = allergens.join(', ');

  function toggleDiet(id: string) {
    setDietTags(dietTags.includes(id) ? dietTags.filter((x) => x !== id) : [...dietTags, id]);
  }

  return (
    <Screen scroll>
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

        <PrimaryButton title={bg.onboarding.review} onPress={() => navigation.navigate('OnboardingDone')} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pad: { padding: spacing.xl, gap: spacing.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
