import React from 'react';
import { StyleSheet, View } from 'react-native';

import { DIET_OPTIONS, dietIdentity, toggleDietTag, type DietTagId } from '@/features/preferences/dietTags';
import { PreferenceChip } from '@/features/preferences/components/MealPreferencesSelector';
import { bg } from '@/shared/i18n/strings';
import { spacing } from '@/shared/theme/spacing';
import { AppText } from '@/shared/ui/AppText';

type Props = {
  value: readonly string[];
  onChange: (value: string[]) => void;
};

export function DietTagSelector({ value, onChange }: Props) {
  const select = (id: DietTagId | 'none') => onChange(toggleDietTag(value, id));

  return (
    <View style={styles.group}>
      <AppText variant="label">{bg.settings.coreDiet}</AppText>
      <View style={styles.chips}>
        <PreferenceChip
          label={bg.onboarding.dietNone}
          selected={dietIdentity(value) == null}
          accessibilityRole="radio"
          onPress={() => select('none')}
        />
        {DIET_OPTIONS.map((diet) => (
          <PreferenceChip
            key={diet.id}
            label={diet.label}
            selected={value.includes(diet.id)}
            accessibilityRole={diet.kind === 'identity' ? 'radio' : 'button'}
            onPress={() => select(diet.id)}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
