import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { bg } from '@/shared/i18n/strings';
import { radius, spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';

const TIPS = [
  { icon: 'layers-outline' as const, label: bg.receipt.tipFlatten },
  { icon: 'sunny-outline' as const, label: bg.receipt.tipLighting },
  { icon: 'receipt-outline' as const, label: bg.receipt.tipTotal },
];

export function ScanTips() {
  const { palette } = useAppTheme();

  return (
    <View style={styles.wrap}>
      <AppText variant="label">{bg.receipt.tipsTitle}</AppText>
      {TIPS.map((tip) => (
        <View key={tip.label} style={styles.row}>
          <View style={[styles.iconWrap, { backgroundColor: palette.primaryMuted }]}>
            <Ionicons name={tip.icon} size={18} color={palette.primary} />
          </View>
          <AppText variant="body" style={styles.tipText}>
            {tip.label}
          </AppText>
        </View>
      ))}
    </View>
  );
}

export function ScanPrivacyNote() {
  const { palette } = useAppTheme();

  return (
    <View style={styles.privacy}>
      <Ionicons name="shield-checkmark-outline" size={16} color={palette.textMuted} />
      <AppText variant="caption" style={styles.privacyText}>
        {bg.receipt.pickHint}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.md },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tipText: { flex: 1 },
  privacy: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  privacyText: { flexShrink: 1, textAlign: 'center' },
});
