import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { bg } from '@/shared/i18n/strings';
import { subtleShadow } from '@/shared/theme/shadows';
import { radius, spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';

import {
  presentReceiptQuota,
  type ReceiptPlanTier,
  type ReceiptQuotaCounts,
} from '../utils/receiptQuota';

type Props = {
  tier: ReceiptPlanTier;
  counts: ReceiptQuotaCounts | null;
  onUpgrade: () => void;
};

function fillTemplate(template: string, values: Record<string, string>): string {
  return Object.entries(values).reduce((text, [key, value]) => text.replace(`{${key}}`, value), template);
}

export function UsageQuotaBanner({ tier, counts, onUpgrade }: Props) {
  const { palette, scheme } = useAppTheme();
  const presentation = counts ? presentReceiptQuota(tier, counts) : null;
  const progress = presentation ? Math.min(1, presentation.used / presentation.limit) : 0;
  const label = presentation
    ? fillTemplate(
        presentation.window === 'week'
          ? bg.receipt.quotaWeek
          : tier === 'premium'
            ? bg.receipt.quotaMonthPremium
            : bg.receipt.quotaMonthFree,
        { used: String(presentation.used), limit: String(presentation.limit) },
      )
    : tier === 'premium'
      ? bg.receipt.quotaUnknownPremium
      : bg.receipt.quotaUnknownFree;

  return (
    <View
      style={[
        styles.card,
        subtleShadow(scheme),
        { backgroundColor: palette.card, borderColor: palette.border },
      ]}
    >
      <AppText variant="body">{label}</AppText>
      {presentation ? (
        <View
          accessibilityRole="progressbar"
          accessibilityValue={{ min: 0, max: presentation.limit, now: presentation.used }}
          style={[styles.track, { backgroundColor: palette.border }]}
        >
          <View
            style={[
              styles.fill,
              { width: `${Math.round(progress * 100)}%`, backgroundColor: palette.primary },
            ]}
          />
        </View>
      ) : null}
      {presentation?.showUpgrade || (!presentation && tier !== 'premium') ? (
        <Pressable
          onPress={onUpgrade}
          accessibilityRole="button"
          accessibilityLabel={bg.receipt.goPremium}
          style={({ pressed }) => [styles.upgrade, { opacity: pressed ? 0.7 : 1 }]}
        >
          <AppText variant="label" style={{ color: palette.primary }}>
            {bg.receipt.goPremium}
          </AppText>
          <Ionicons name="arrow-forward" size={16} color={palette.primary} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.md,
  },
  track: {
    height: spacing.sm,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: radius.pill,
  },
  upgrade: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.sm,
  },
});
