import React from 'react';
import { StyleSheet, View } from 'react-native';

import type { NutritionPer100g } from '@/features/suggestions/hooks/useSuggestionsQuery';
import { bg } from '@/shared/i18n/strings';
import { radius, spacing } from '@/shared/theme/spacing';
import { typography } from '@/shared/theme/typography';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';

type Props = {
  nutrition: NutritionPer100g;
  style?: object;
};

/** Small 4-up stat row showing AI-estimated calories/protein/carbs/fat per 100g. Reused on Suggestions and Favorites cards. */
export function NutritionStats({ nutrition, style }: Props) {
  const { palette } = useAppTheme();

  const stats = [
    { label: bg.suggestions.calories, value: `${Math.round(nutrition.calories)}` },
    { label: bg.suggestions.protein, value: `${Math.round(nutrition.protein_g)}g` },
    { label: bg.suggestions.carbs, value: `${Math.round(nutrition.carbs_g)}g` },
    { label: bg.suggestions.fat, value: `${Math.round(nutrition.fat_g)}g` },
  ];

  return (
    <View style={style}>
      <AppText variant="label">{bg.suggestions.nutritionPer100g}</AppText>
      <View style={styles.row}>
        {stats.map((stat) => (
          <View
            key={stat.label}
            style={[styles.stat, { backgroundColor: palette.cream, borderColor: palette.chipBorder }]}
          >
            <AppText style={{ ...typography.body, color: palette.primary, fontWeight: '700' }}>{stat.value}</AppText>
            <AppText variant="caption">{stat.label}</AppText>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
  stat: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
  },
});
