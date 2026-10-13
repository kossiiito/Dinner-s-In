import { Ionicons } from '@expo/vector-icons';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { RootStackParamList } from '@/app/navigation/types';
import { OnboardingFrame } from '@/features/onboarding/components/OnboardingFrame';
import { ONBOARDING_ALLERGENS } from '@/features/onboarding/onboardingOptions';
import {
  ALLERGEN_NAME_MAX_LENGTH,
  addAllergen,
  sameAllergen,
} from '@/features/preferences/allergenTags';
import { PreferenceChip } from '@/features/preferences/components/MealPreferencesSelector';
import { DIET_OPTIONS, dietIdentity, toggleDietTag, type DietTagId } from '@/features/preferences/dietTags';
import { bg } from '@/shared/i18n/strings';
import { useOnboardingStore } from '@/shared/storage/onboardingStore';
import { spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';
import { Input } from '@/shared/ui/Input';

type Props = NativeStackScreenProps<RootStackParamList, 'OnboardingDiet'>;

const IDENTITY_DIETS = DIET_OPTIONS.filter((diet) => diet.kind === 'identity');
const ADDON_DIETS = DIET_OPTIONS.filter((diet) => diet.kind === 'addon');

export function OnboardingDietScreen({ navigation }: Props) {
  const { palette } = useAppTheme();
  const dietTags = useOnboardingStore((s) => s.dietTags);
  const setDietTags = useOnboardingStore((s) => s.setDietTags);
  const allergens = useOnboardingStore((s) => s.allergens);
  const setAllergens = useOnboardingStore((s) => s.setAllergens);
  const [draft, setDraft] = useState('');
  const noneSelected = dietIdentity(dietTags) == null;
  const customAllergens = allergens.filter(
    (item) => !ONBOARDING_ALLERGENS.some((preset) => sameAllergen(item, preset)),
  );

  function toggleDiet(id: DietTagId | 'none') {
    setDietTags(toggleDietTag(dietTags, id));
  }

  function allergenSelected(label: string) {
    return allergens.some((item) => sameAllergen(item, label));
  }

  function toggleAllergen(label: string) {
    setAllergens(
      allergenSelected(label)
        ? allergens.filter((item) => !sameAllergen(item, label))
        : [...allergens, label],
    );
  }

  function removeAllergen(label: string) {
    setAllergens(allergens.filter((item) => !sameAllergen(item, label)));
  }

  function addCustomAllergen(raw: string) {
    const result = addAllergen(allergens, raw, ONBOARDING_ALLERGENS);
    if (result.status === 'empty') return;
    setDraft('');
    if (result.status === 'added') setAllergens(result.values);
  }

  return (
    <OnboardingFrame
      step={3}
      onBack={() => navigation.goBack()}
      ctaTitle={bg.onboarding.next}
      onContinue={() => navigation.navigate('OnboardingCooking')}
      avoidKeyboard
    >
      <AppText variant="title">{bg.onboarding.dietTitle}</AppText>

      <View style={styles.group}>
        <AppText variant="label">{bg.onboarding.dietChips}</AppText>
        <AppText variant="muted">{bg.onboarding.dietHint}</AppText>
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel={bg.onboarding.dietChips}
          style={styles.chips}
        >
          <PreferenceChip
            label={bg.onboarding.dietNone}
            selected={noneSelected}
            accessibilityRole="radio"
            onPress={() => toggleDiet('none')}
          />
          {IDENTITY_DIETS.map((diet) => (
            <PreferenceChip
              key={diet.id}
              label={diet.label}
              selected={dietTags.includes(diet.id)}
              accessibilityRole="radio"
              onPress={() => toggleDiet(diet.id)}
            />
          ))}
        </View>
        <AppText variant="label">{bg.onboarding.dietAddons}</AppText>
        <View style={styles.chips}>
          {ADDON_DIETS.map((diet) => (
            <PreferenceChip
              key={diet.id}
              label={diet.label}
              selected={dietTags.includes(diet.id)}
              accessibilityRole="button"
              onPress={() => toggleDiet(diet.id)}
            />
          ))}
        </View>
      </View>

      <View style={styles.group}>
        <AppText variant="label">{bg.onboarding.commonAllergens}</AppText>
        <View style={styles.chips}>
          {ONBOARDING_ALLERGENS.map((allergen) => (
            <PreferenceChip
              key={allergen}
              label={allergen}
              selected={allergenSelected(allergen)}
              onPress={() => toggleAllergen(allergen)}
            />
          ))}
        </View>
        <AppText variant="caption">{bg.onboarding.allergenScope}</AppText>
        {customAllergens.length > 0 ? (
          <View style={styles.chips}>
            {customAllergens.map((item) => (
              <PreferenceChip
                key={item}
                label={item}
                selected
                accessibilityLabel={`${bg.settings.removeAllergen} ${item}`}
                onPress={() => removeAllergen(item)}
              />
            ))}
          </View>
        ) : null}
        <View style={styles.addRow}>
          <View style={styles.input}>
            <Input
              value={draft}
              onChangeText={setDraft}
              placeholder={bg.onboarding.allergenAddPlaceholder}
              onSubmitEditing={() => addCustomAllergen(draft)}
              returnKeyType="done"
              maxLength={ALLERGEN_NAME_MAX_LENGTH}
              autoCorrect
            />
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={bg.settings.addAllergen}
            onPress={() => addCustomAllergen(draft)}
            style={[styles.addButton, { borderColor: palette.border, backgroundColor: palette.card }]}
          >
            <Ionicons name="add" size={22} color={palette.text} />
          </Pressable>
        </View>
      </View>

      <AppText variant="caption">{bg.onboarding.dietSub}</AppText>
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
  addRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  input: { flex: 1 },
  addButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
