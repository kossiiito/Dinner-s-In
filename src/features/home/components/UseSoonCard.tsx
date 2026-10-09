import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { PantryItem } from '@/features/pantry/state/pantryStore';
import { getPantryItemEmoji } from '@/features/pantry/utils/pantryItemEmoji';
import { getUseSoonItems } from '@/features/pantry/utils/useSoonItems';
import { bg } from '@/shared/i18n/strings';
import { cardShadow } from '@/shared/theme/shadows';
import { radius, spacing } from '@/shared/theme/spacing';
import { typography } from '@/shared/theme/typography';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';

type Props = {
  items: PantryItem[];
  onPress: () => void;
};

const PREVIEW_COUNT = 4;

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
  const [expanded, setExpanded] = useState(false);

  const useSoonItems = useMemo(() => getUseSoonItems(items), [items]);
  if (useSoonItems.length === 0) return null;

  const hiddenCount = Math.max(0, useSoonItems.length - PREVIEW_COUNT);
  const visible = expanded ? useSoonItems : useSoonItems.slice(0, PREVIEW_COUNT);

  return (
    <View
      style={[
        styles.card,
        cardShadow(scheme),
        { backgroundColor: palette.surface, borderColor: palette.border },
      ]}
    >
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={bg.home.useSoonSub.replace('{count}', String(useSoonItems.length))}
        style={({ pressed }) => [styles.header, { opacity: pressed ? 0.92 : 1 }]}
      >
        <AppText variant="subtitle" style={styles.title}>
          {bg.home.useSoonTitle}
        </AppText>
        <View style={[styles.countBadge, { backgroundColor: palette.warningSurface }]}>
          <AppText variant="caption" style={[styles.countText, { color: palette.warningText }]}>
            {`${useSoonItems.length} ${bg.home.items}`}
          </AppText>
        </View>
      </Pressable>

      <AppText variant="muted" style={styles.subtitle}>
        {bg.home.useSoonSub.replace('{count}', String(useSoonItems.length))}
      </AppText>

      <View style={styles.itemList}>
        {visible.map((item, index) => (
          <View key={item.id}>
            {index > 0 ? <View style={[styles.divider, { backgroundColor: palette.border }]} /> : null}
            <View style={styles.itemRow}>
              <AppText style={styles.itemEmoji}>{getPantryItemEmoji(item)}</AppText>
              <AppText style={[styles.itemName, { color: palette.text }]} numberOfLines={1}>
                {item.name}
              </AppText>
              <View style={[styles.expiryBadge, { backgroundColor: palette.warningSurface }]}>
                <AppText variant="caption" style={[styles.expiryText, { color: palette.warningText }]}>
                  {formatExpiryLabel(item.estimatedExpiresAt!)}
                </AppText>
              </View>
            </View>
          </View>
        ))}
      </View>

      {hiddenCount > 0 && !expanded ? (
        <Pressable
          onPress={() => setExpanded(true)}
          accessibilityRole="button"
          accessibilityLabel={bg.home.useSoonMore.replace('{count}', String(hiddenCount))}
          style={({ pressed }) => [styles.moreBtn, { opacity: pressed ? 0.7 : 1 }]}
        >
          <AppText variant="label" style={{ color: palette.primary }}>
            {bg.home.useSoonMore.replace('{count}', String(hiddenCount))}
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  header: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  title: {
    ...typography.subtitle,
    fontWeight: '700',
    flex: 1,
  },
  countBadge: {
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  countText: {
    fontWeight: '600',
  },
  subtitle: {
    ...typography.caption,
  },
  itemList: {
    marginTop: spacing.xs,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 28,
  },
  itemRow: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  itemEmoji: {
    width: 20,
    fontSize: 16,
    lineHeight: 20,
    textAlign: 'center',
  },
  itemName: {
    flex: 1,
    ...typography.meta,
    fontWeight: '500',
  },
  expiryBadge: {
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xxs,
  },
  expiryText: {
    fontWeight: '600',
    textTransform: 'capitalize',
  },
  moreBtn: {
    minHeight: 44,
    alignSelf: 'flex-start',
    justifyContent: 'center',
  },
});
