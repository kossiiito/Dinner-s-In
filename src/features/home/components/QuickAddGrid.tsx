import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import type { PantryUnit } from '@/features/pantry/state/pantryStore';
import { bg } from '@/shared/i18n/strings';
import { radius, spacing } from '@/shared/theme/spacing';
import { typography } from '@/shared/theme/typography';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';

export type QuickAddItem = {
  id: string;
  name: string;
  emoji: string;
  defaultUnit?: PantryUnit;
};

export const QUICK_ADD_ITEMS: QuickAddItem[] = [
  { id: 'eggs', name: 'Eggs', emoji: '🥚', defaultUnit: 'pcs' },
  { id: 'tomatoes', name: 'Tomatoes', emoji: '🍅', defaultUnit: 'pcs' },
  { id: 'onion', name: 'Onion', emoji: '🧅', defaultUnit: 'pcs' },
  { id: 'cheese', name: 'Cheese', emoji: '🧀', defaultUnit: 'g' },
  { id: 'chicken', name: 'Chicken', emoji: '🍗', defaultUnit: 'g' },
  { id: 'rice', name: 'Rice', emoji: '🍚', defaultUnit: 'g' },
  { id: 'more', name: bg.home.quickAddMore, emoji: '⋯' },
];

type Props = {
  selectedIds: Set<string>;
  onToggle: (id: string, name: string) => void;
};

export function QuickAddGrid({ selectedIds, onToggle }: Props) {
  const { palette } = useAppTheme();

  return (
    <View style={styles.section}>
      <AppText variant="subtitle" style={styles.title}>
        {bg.home.quickAdd}
      </AppText>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
      >
        {QUICK_ADD_ITEMS.map((item) => {
          const selected = selectedIds.has(item.id);
          const isMore = item.id === 'more';

          return (
            <Pressable
              key={item.id}
              onPress={() => onToggle(item.id, item.name)}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              style={({ pressed }) => [
                styles.chip,
                {
                  borderColor: selected ? palette.primary : palette.border,
                  backgroundColor: selected ? palette.primaryMuted : palette.card,
                  opacity: pressed ? 0.88 : 1,
                },
              ]}
            >
              {isMore ? (
                <Ionicons name="ellipsis-horizontal" size={16} color={selected ? palette.primary : palette.chipIcon} />
              ) : (
                <AppText style={styles.chipEmoji}>{item.emoji}</AppText>
              )}
              <AppText
                style={[styles.chipLabel, { color: selected ? palette.primary : palette.text }]}
                numberOfLines={1}
              >
                {item.name}
              </AppText>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: spacing.md,
  },
  title: {
    ...typography.subtitle,
    fontWeight: '700',
  },
  row: {
    gap: spacing.sm,
    paddingRight: spacing.lg,
  },
  chip: {
    height: 36,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
  },
  chipLabel: {
    ...typography.chip,
    fontWeight: '500',
  },
  chipEmoji: {
    fontSize: 16,
    lineHeight: 20,
  },
});
