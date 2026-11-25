import React from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { radius, spacing } from '@/shared/theme/spacing';
import { typography } from '@/shared/theme/typography';
import { useAppTheme } from '@/shared/theme/ThemeProvider';

import { AppText } from './AppText';
import { lightImpact } from './haptics';

type Props = {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  icon?: string;
  accessibilityRole?: 'button' | 'radio';
  accessibilityLabel?: string;
};

export function Chip({ label, selected, onPress, icon, accessibilityRole, accessibilityLabel }: Props) {
  const { palette } = useAppTheme();
  const active = Boolean(selected);

  return (
    <Pressable
      onPress={onPress ? () => {
        lightImpact();
        onPress();
      } : undefined}
      disabled={!onPress}
      accessibilityRole={onPress ? (accessibilityRole ?? 'button') : undefined}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected: active, disabled: !onPress }}
      style={({ pressed }) => [
        styles.chip,
        {
          borderColor: active ? palette.primary : palette.chipBorder,
          backgroundColor: active ? palette.primaryMuted : palette.cream,
          borderWidth: active ? 2 : 1,
          opacity: pressed && onPress ? 0.88 : 1,
          transform: [{ scale: pressed && onPress ? 0.97 : 1 }],
        },
      ]}
    >
      <AppText
        style={{
          color: active ? palette.brassText : palette.text,
          ...typography.chip,
          fontWeight: active ? '600' : '500',
        }}
      >
        {icon ? `${icon} ` : ''}
        {label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.md + 2,
    borderRadius: radius.pill,
    minHeight: 44,
    justifyContent: 'center',
  },
});
