import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { PantryItemIcon } from '@/features/pantry/components/PantryItemIcon';
import type { PantryUnit } from '@/features/pantry/state/pantryStore';
import { bg } from '@/shared/i18n/strings';
import { radius, spacing } from '@/shared/theme/spacing';
import { typography } from '@/shared/theme/typography';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';

export type QuickAddItem = {
  id: string;
  name: string;
  defaultUnit?: PantryUnit;
};

export const QUICK_ADD_ITEMS: QuickAddItem[] = [
  { id: 'eggs', name: 'Eggs', defaultUnit: 'pcs' },
  { id: 'tomatoes', name: 'Tomatoes', defaultUnit: 'pcs' },
  { id: 'onion', name: 'Onion', defaultUnit: 'pcs' },
  { id: 'cheese', name: 'Cheese', defaultUnit: 'g' },
  { id: 'chicken', name: 'Chicken', defaultUnit: 'g' },
  { id: 'rice', name: 'Rice', defaultUnit: 'g' },
  { id: 'more', name: bg.home.quickAddMore },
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
                <PantryItemIcon name={item.name} size={16} />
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
    minHeight: 44,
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
});
