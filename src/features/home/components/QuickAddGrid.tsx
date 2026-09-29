import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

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
  const { palette, scheme } = useAppTheme();
  const isDark = scheme === 'dark';

  return (
    <View style={styles.section}>
      <AppText variant="subtitle" style={styles.title}>
        {bg.home.quickAdd}
      </AppText>

      <View style={styles.grid}>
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
                  borderColor: palette.chipBorder,
                  backgroundColor: selected
                    ? isDark
                      ? 'rgba(200, 98, 64, 0.25)'
                      : 'rgba(200, 98, 64, 0.15)'
                    : palette.cream,
                  opacity: pressed ? 0.88 : 1,
                  transform: [{ scale: pressed ? 0.98 : 1 }],
                },
                selected && styles.chipSelected,
              ]}
            >
              <AppText
                style={[
                  styles.chipLabel,
                  { color: selected ? palette.primary : palette.text },
                ]}
                numberOfLines={1}
              >
                {item.name}
              </AppText>
              {isMore ? (
                <Ionicons
                  name="ellipsis-horizontal"
                  size={20}
                  color={selected ? palette.primary : palette.chipIcon}
                />
              ) : (
                <AppText style={styles.chipEmoji}>{item.emoji}</AppText>
              )}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: spacing.lg,
  },
  title: {
    ...typography.subtitle,
    fontWeight: '700',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  chip: {
    width: '47%',
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  chipSelected: {
    borderWidth: 2,
    borderColor: 'rgba(65, 118, 106, 0.4)',
  },
  chipLabel: {
    ...typography.chip,
    fontWeight: '500',
    flexShrink: 1,
    marginRight: spacing.sm,
  },
  chipEmoji: {
    fontSize: 18,
    lineHeight: 22,
  },
});
