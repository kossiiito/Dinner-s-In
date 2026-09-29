import { Ionicons } from '@expo/vector-icons';
import React, { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { PantryItem } from '@/features/pantry/state/pantryStore';
import { getUseSoonItems } from '@/features/pantry/utils/useSoonItems';
import { getPantryItemEmoji } from '@/features/pantry/utils/pantryItemEmoji';
import { bg } from '@/shared/i18n/strings';
import { radius, spacing } from '@/shared/theme/spacing';
import { cardShadow } from '@/shared/theme/shadows';
import { typography } from '@/shared/theme/typography';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';

type Props = {
  items: PantryItem[];
  onPress: () => void;
};

function daysUntil(isoDate: string): number {
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const expiry = new Date(isoDate);
  expiry.setHours(0, 0, 0, 0);
  return Math.ceil((expiry.getTime() - now.getTime()) / (24 * 60 * 60 * 1000));
}

function formatExpiryLabel(isoDate: string): string {
  const days = daysUntil(isoDate);
  if (days <= 0) return bg.home.useSoonToday;
  if (days === 1) return bg.home.useSoonTomorrow;
  return bg.home.useSoonDays.replace('{days}', String(days));
}

export function UseSoonCard({ items, onPress }: Props) {
  const { palette, scheme } = useAppTheme();

  const useSoonItems = useMemo(() => getUseSoonItems(items), [items]);
  if (useSoonItems.length === 0) return null;

  const preview = useSoonItems.slice(0, 4);
  const extraCount = useSoonItems.length - preview.length;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.card,
        cardShadow(scheme),
        {
          backgroundColor: palette.surface,
          borderColor: palette.danger,
          opacity: pressed ? 0.92 : 1,
        },
      ]}
    >
      <View style={[styles.iconWrap, { backgroundColor: `${palette.danger}18` }]}>
        <Ionicons name="time-outline" size={24} color={palette.danger} />
      </View>

      <View style={styles.textCol}>
        <AppText variant="subtitle" style={styles.title}>
          {bg.home.useSoonTitle}
        </AppText>
        <AppText variant="muted" style={styles.subtitle}>
          {bg.home.useSoonSub.replace('{count}', String(useSoonItems.length))}
        </AppText>
        <View style={styles.itemList}>
          {preview.map((item) => (
            <View key={item.id} style={styles.itemRow}>
              <AppText style={styles.itemEmoji}>{getPantryItemEmoji(item)}</AppText>
              <AppText variant="muted" style={styles.itemName} numberOfLines={1}>
                {item.name}
              </AppText>
              <AppText variant="caption" style={{ color: palette.danger }}>
                {formatExpiryLabel(item.estimatedExpiresAt!)}
              </AppText>
            </View>
          ))}
          {extraCount > 0 ? (
            <AppText variant="caption" style={{ color: palette.textMuted }}>
              {bg.home.useSoonMore.replace('{count}', String(extraCount))}
            </AppText>
          ) : null}
        </View>
        <AppText variant="label" style={{ color: palette.primary, marginTop: spacing.xs }}>
          {bg.home.useSoonCta}
        </AppText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    borderRadius: radius.xl,
    borderWidth: 1,
    padding: spacing.lg,
  },
  iconWrap: {
    width: 44,
    height: 44,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  title: {
    ...typography.subtitle,
    fontWeight: '700',
  },
  subtitle: {
    ...typography.caption,
  },
  itemList: {
    marginTop: spacing.sm,
    gap: spacing.xs,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  itemEmoji: {
    width: 24,
    fontSize: 18,
    lineHeight: 22,
    textAlign: 'center',
  },
  itemName: {
    flex: 1,
    ...typography.caption,
  },
});
