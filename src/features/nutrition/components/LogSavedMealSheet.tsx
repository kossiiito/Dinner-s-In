import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { FavoriteRecipe } from '@/features/favorites/hooks/useFavorites';
import {
  scaleFavoriteNutrition,
  TYPICAL_PORTION_GRAMS,
} from '@/features/nutrition/utils/scaleFavoriteNutrition';
import { NutritionStats } from '@/features/suggestions/components/NutritionStats';
import type { NutritionPer100g } from '@/features/suggestions/hooks/useSuggestionsQuery';
import { formatIngredientLine } from '@/features/suggestions/utils/formatIngredientLine';
import { NUTRITION_DISCLAIMER } from '@/shared/constants/legal';
import { bg } from '@/shared/i18n/strings';
import { radius, spacing } from '@/shared/theme/spacing';
import { typography } from '@/shared/theme/typography';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { sanitizeDigits } from '@/shared/utils/numericInput';
import { AppText } from '@/shared/ui/AppText';
import { Badge } from '@/shared/ui/Badge';
import { Chip } from '@/shared/ui/Chip';
import { Input } from '@/shared/ui/Input';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';

type Props = {
  recipe: FavoriteRecipe | null;
  logging: boolean;
  removing: boolean;
  onClose: () => void;
  onLog: (grams: number) => void;
  onRemove: () => void;
};

function PortionMacros({ grams, nutrition }: { grams: number; nutrition: NutritionPer100g }) {
  const { palette } = useAppTheme();
  const scaled = scaleFavoriteNutrition(grams, nutrition);
  const stats = [
    { label: bg.suggestions.calories, value: `${scaled.calories}` },
    { label: bg.suggestions.protein, value: `${scaled.protein_g}g` },
    { label: bg.suggestions.carbs, value: `${scaled.carbs_g}g` },
    { label: bg.suggestions.fat, value: `${scaled.fat_g}g` },
  ];

  return (
    <View style={styles.section}>
      <AppText variant="label">{bg.nutrition.portionFor.replace('{grams}', String(grams))}</AppText>
      <View style={styles.macroRow}>
        {stats.map((stat) => (
          <View
            key={stat.label}
            style={[styles.stat, { backgroundColor: palette.cream, borderColor: palette.chipBorder }]}
          >
            <AppText style={{ ...typography.body, color: palette.primary, fontWeight: '700' }}>
              {stat.value}
            </AppText>
            <AppText variant="caption">{stat.label}</AppText>
          </View>
        ))}
      </View>
    </View>
  );
}

export function LogSavedMealSheet({ recipe, logging, removing, onClose, onLog, onRemove }: Props) {
  const { palette } = useAppTheme();
  const insets = useSafeAreaInsets();
  const [gramsInput, setGramsInput] = useState('');
  const favoriteId = recipe?.favoriteId;
  const nutrition = recipe?.nutrition_per_100g;
  const grams = Number(gramsInput);

  useEffect(() => {
    setGramsInput('');
  }, [favoriteId]);

  return (
    <Modal visible={recipe != null} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <Pressable
          style={styles.backdrop}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={bg.common.cancel}
        />
        {recipe && nutrition ? (
          <View
            style={[
              styles.sheet,
              {
                backgroundColor: palette.card,
                paddingBottom: insets.bottom + spacing.lg,
              },
            ]}
          >
            <View style={styles.header}>
              <AppText variant="title" style={styles.title}>
                {recipe.title}
              </AppText>
              <Pressable
                onPress={onClose}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={bg.common.cancel}
                style={styles.iconButton}
              >
                <Ionicons name="close" size={22} color={palette.textMuted} />
              </Pressable>
            </View>

            <ScrollView
              style={styles.scrollView}
              contentContainerStyle={styles.scroll}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {recipe.minutes != null || recipe.servings != null ? (
                <View style={styles.badges}>
                  {recipe.minutes != null ? (
                    <Badge label={`${recipe.minutes} ${bg.common.min}`} />
                  ) : null}
                  {recipe.servings != null ? (
                    <Badge label={bg.suggestions.servingsCount.replace('{count}', String(recipe.servings))} />
                  ) : null}
                </View>
              ) : null}

              {grams > 0 ? <PortionMacros grams={grams} nutrition={nutrition} /> : null}
              <NutritionStats nutrition={nutrition} style={styles.section} />

              <AppText variant="label" style={styles.section}>
                {bg.suggestions.ingredients}
              </AppText>
              {recipe.ingredients.map((ingredient, index) => (
                <AppText key={`${ingredient.name}-${index}`} variant="muted">
                  • {formatIngredientLine(ingredient)}
                </AppText>
              ))}

              <AppText variant="label" style={styles.section}>
                {bg.suggestions.steps}
              </AppText>
              {recipe.steps.map((step, index) => (
                <View key={`${index}-${step.slice(0, 12)}`} style={styles.step}>
                  <View style={[styles.stepNum, { backgroundColor: palette.primary }]}>
                    <AppText style={{ color: palette.primaryContrast, fontWeight: '700', fontSize: 13 }}>
                      {index + 1}
                    </AppText>
                  </View>
                  <AppText variant="muted" style={styles.stepText}>
                    {step}
                  </AppText>
                </View>
              ))}

              <AppText variant="caption" style={styles.disclaimer}>
                {recipe.nutrition_disclaimer || NUTRITION_DISCLAIMER}
              </AppText>
            </ScrollView>

            <Input
              label={bg.nutrition.gramsPlaceholder}
              value={gramsInput}
              onChangeText={(text) => setGramsInput(sanitizeDigits(text))}
              keyboardType="number-pad"
            />
            <Chip
              label={bg.nutrition.typicalPortion}
              selected={grams === TYPICAL_PORTION_GRAMS}
              onPress={() => setGramsInput(String(TYPICAL_PORTION_GRAMS))}
            />
            <PrimaryButton
              title={bg.nutrition.logMeal}
              loading={logging}
              disabled={!grams}
              onPress={() => onLog(grams)}
            />
            <PrimaryButton
              title={bg.nutrition.removeSaved}
              variant="secondary"
              iconName="trash-outline"
              loading={removing}
              disabled={logging}
              onPress={onRemove}
              style={{ borderColor: palette.danger }}
            />
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end' },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
  },
  sheet: {
    maxHeight: '88%',
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: spacing.lg,
    gap: spacing.md,
  },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  title: { flex: 1 },
  iconButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollView: { flexShrink: 1 },
  scroll: { gap: spacing.sm, paddingBottom: spacing.sm },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  section: { marginTop: spacing.md },
  macroRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
  stat: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  step: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm, alignItems: 'flex-start' },
  stepNum: {
    width: 24,
    height: 24,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: { flex: 1 },
  disclaimer: { marginTop: spacing.md, lineHeight: 18 },
});
