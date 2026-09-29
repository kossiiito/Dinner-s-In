import React from 'react';
import { StyleSheet, View } from 'react-native';

import { radius, spacing } from '@/shared/theme/spacing';
import { typography } from '@/shared/theme/typography';
import { useAppTheme } from '@/shared/theme/ThemeProvider';

import { AppText } from './AppText';

type Variant = 'default' | 'success' | 'warning' | 'premium';

type Props = {
  label: string;
  variant?: Variant;
};

export function Badge({ label, variant = 'default' }: Props) {
  const { palette } = useAppTheme();

  const colors = {
    default: { bg: palette.cream, text: palette.textMuted },
    success: { bg: `${palette.success}22`, text: palette.success },
    warning: { bg: `${palette.brassMid}33`, text: palette.brassDark },
    premium: { bg: `${palette.primary}22`, text: palette.primary },
  }[variant];

  return (
    <View style={[styles.badge, { backgroundColor: colors.bg, borderColor: palette.chipBorder }]}>
      <AppText style={{ ...typography.badge, color: colors.text }}>{label}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
});
