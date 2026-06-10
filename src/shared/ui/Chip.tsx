import React from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { radius, spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';

import { AppText } from './AppText';

type Props = {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  icon?: string;
};

export function Chip({ label, selected, onPress, icon }: Props) {
  const { palette } = useAppTheme();
  const active = Boolean(selected);

  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: active ? palette.primary : palette.card,
          borderColor: active ? palette.primary : palette.border,
          opacity: pressed && onPress ? 0.85 : 1,
          transform: [{ scale: pressed && onPress ? 0.97 : 1 }],
        },
      ]}
    >
      <AppText style={{ color: active ? palette.primaryContrast : palette.text, fontSize: 14 }}>
        {icon ? `${icon} ` : ''}{label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.md + 2,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
});
