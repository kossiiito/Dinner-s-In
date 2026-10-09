import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { bg } from '@/shared/i18n/strings';
import { radius, spacing } from '@/shared/theme/spacing';
import { cardShadow } from '@/shared/theme/shadows';
import { typography } from '@/shared/theme/typography';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';

type Props = {
  count: number;
  onAdd: () => void;
};

export function PantrySummaryCard({ count, onAdd }: Props) {
  const { palette, scheme } = useAppTheme();

  const countLabel = count === 0 ? bg.home.emptyPantry : `${count} ${bg.home.items}`;

  return (
    <View
      style={[
        styles.card,
        cardShadow(scheme),
        { backgroundColor: palette.surface, borderColor: palette.border },
      ]}
    >
      <View style={[styles.iconWrap, { backgroundColor: palette.primaryMuted }]}>
        <Ionicons name="archive-outline" size={24} color={palette.primary} />
      </View>

      <View style={styles.textCol}>
        <AppText variant="subtitle" style={styles.title}>
          {bg.home.pantryStats}
        </AppText>
        <AppText variant="muted" style={styles.subtitle}>
          {countLabel}
        </AppText>
      </View>

      <Pressable
        onPress={onAdd}
        accessibilityRole="button"
        accessibilityLabel="Add item to pantry"
        style={({ pressed }) => [
          styles.plusBtn,
          {
            backgroundColor: palette.primary,
            opacity: pressed ? 0.9 : 1,
            transform: [{ scale: pressed ? 0.95 : 1 }],
          },
        ]}
      >
        <Ionicons name="add" size={22} color={palette.primaryContrast} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: spacing.lg,
  },
  iconWrap: {
    width: 48,
    height: 48,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textCol: {
    flex: 1,
    minWidth: 0,
    gap: spacing.xs,
  },
  title: {
    ...typography.subtitle,
    fontWeight: '700',
  },
  subtitle: {
    ...typography.caption,
  },
  plusBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
