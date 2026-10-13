import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ONBOARDING_ALLERGENS } from '@/features/onboarding/onboardingOptions';
import {
  ALLERGEN_NAME_MAX_LENGTH,
  addAllergen,
  sameAllergen,
} from '@/features/preferences/allergenTags';
import { PreferenceChip } from '@/features/preferences/components/MealPreferencesSelector';
import { bg } from '@/shared/i18n/strings';
import { spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';
import { Input } from '@/shared/ui/Input';

type Props = {
  value: readonly string[];
  onChange: (value: string[]) => void;
};

export function AllergenTagField({ value, onChange }: Props) {
  const { palette } = useAppTheme();
  const [draft, setDraft] = useState('');

  const remove = (item: string) => onChange(value.filter((entry) => !sameAllergen(entry, item)));

  const add = (raw: string) => {
    const result = addAllergen(value, raw, ONBOARDING_ALLERGENS);
    if (result.status === 'empty') return;
    setDraft('');
    if (result.status === 'added') onChange(result.values);
  };

  const togglePreset = (label: string) => {
    if (value.some((item) => sameAllergen(item, label))) remove(label);
    else onChange([...value, label]);
  };

  return (
    <View style={styles.stack}>
      <View style={styles.group}>
        <AppText variant="label">{bg.onboarding.commonAllergens}</AppText>
        <View style={styles.chips}>
          {ONBOARDING_ALLERGENS.map((allergen) => (
            <PreferenceChip
              key={allergen}
              label={allergen}
              selected={value.some((item) => sameAllergen(item, allergen))}
              onPress={() => togglePreset(allergen)}
            />
          ))}
        </View>
      </View>
      <View style={styles.group}>
        <AppText variant="label">{bg.onboarding.allergens}</AppText>
        {value.length > 0 ? (
          <View style={styles.chips}>
            {value.map((item) => (
              <PreferenceChip
                key={item}
                label={`${item} ×`}
                selected
                accessibilityLabel={`${bg.settings.removeAllergen} ${item}`}
                onPress={() => remove(item)}
              />
            ))}
          </View>
        ) : null}
        <View style={styles.addRow}>
          <View style={styles.input}>
            <Input
              value={draft}
              onChangeText={setDraft}
              placeholder={bg.onboarding.allergensPlaceholder}
              onSubmitEditing={() => add(draft)}
              returnKeyType="done"
              maxLength={ALLERGEN_NAME_MAX_LENGTH}
              autoCorrect
            />
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={bg.settings.addAllergen}
            onPress={() => add(draft)}
            style={[styles.addButton, { borderColor: palette.border, backgroundColor: palette.card }]}
          >
            <Ionicons name="add" size={22} color={palette.text} />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: spacing.md },
  group: { gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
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
