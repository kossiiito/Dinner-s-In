import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import type { RecipeIngredient } from '@/features/suggestions/hooks/useSuggestionsQuery';
import { formatIngredientLine } from '@/features/suggestions/utils/formatIngredientLine';
import { bg } from '@/shared/i18n/strings';
import { spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';

type Props = {
  ingredients: RecipeIngredient[];
  checked: ReadonlySet<number>;
  onToggle: (index: number) => void;
};

export function IngredientChecklist({ ingredients, checked, onToggle }: Props) {
  const { palette, scheme } = useAppTheme();

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <AppText variant="subtitle">{bg.suggestions.ingredients}</AppText>
        {ingredients.length > 0 ? (
          <AppText variant="meta">
            {bg.cookMode.ingredientsReady
              .replace('{checked}', String(checked.size))
              .replace('{total}', String(ingredients.length))}
          </AppText>
        ) : null}
      </View>

      {ingredients.length === 0 ? <AppText variant="muted">{bg.cookMode.noIngredients}</AppText> : null}

      {ingredients.map((ingredient, index) => {
        const isChecked = checked.has(index);
        const line = formatIngredientLine(ingredient);
        return (
          <Pressable
            key={`${ingredient.name}-${index}`}
            onPress={() => onToggle(index)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: isChecked }}
            accessibilityLabel={line}
            style={({ pressed }) => [
              styles.row,
              { borderColor: palette.border },
              pressed ? { backgroundColor: palette.pressedOverlay } : null,
            ]}
          >
            <Ionicons
              name={isChecked ? 'checkbox' : 'square-outline'}
              size={24}
              color={isChecked ? palette.success : palette.textMuted}
            />
            <AppText
              // Android drops the line-through when only the color changes in place,
              // so a theme switch remounts the label.
              key={scheme}
              variant={isChecked ? 'muted' : 'body'}
              style={[styles.label, isChecked && styles.done]}
            >
              {line}
            </AppText>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.sm },
  header: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: spacing.xs,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 48,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  label: { flex: 1 },
  done: { textDecorationLine: 'line-through' },
});
