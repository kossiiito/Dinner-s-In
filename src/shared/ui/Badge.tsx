import React from 'react';
import { StyleSheet, View } from 'react-native';

import { radius, spacing } from '@/shared/theme/spacing';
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
    default: { bg: palette.border, text: palette.text },
    success: { bg: `${palette.success}22`, text: palette.success },
    warning: { bg: `${palette.accent}33`, text: palette.accent },
    premium: { bg: `${palette.primary}22`, text: palette.primary },
  }[variant];

  return (
    <View style={[styles.badge, { backgroundColor: colors.bg }]}>
      <AppText style={{ color: colors.text, fontSize: 12, fontWeight: '600' }}>{label}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
    alignSelf: 'flex-start',
  },
});
