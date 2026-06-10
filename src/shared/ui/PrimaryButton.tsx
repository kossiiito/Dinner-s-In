import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, ViewStyle } from 'react-native';

import { radius, spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '../theme/ThemeProvider';

type Props = {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'ghost' | 'accent';
  style?: ViewStyle;
  loading?: boolean;
  disabled?: boolean;
  icon?: string;
};

export function PrimaryButton({
  title,
  onPress,
  variant = 'primary',
  style,
  loading,
  disabled,
  icon,
}: Props) {
  const { palette } = useAppTheme();
  const isPrimary = variant === 'primary';
  const isAccent = variant === 'accent';
  const bg = isPrimary ? palette.primary : isAccent ? palette.accent : 'transparent';
  const border = isPrimary || isAccent ? bg : palette.border;
  const textColor = isPrimary || isAccent ? palette.primaryContrast : palette.text;

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.base,
        {
          backgroundColor: bg,
          borderColor: border,
          opacity: disabled ? 0.5 : pressed ? 0.88 : 1,
          transform: [{ scale: pressed && !disabled ? 0.98 : 1 }],
        },
        !isPrimary && !isAccent && styles.ghostBorder,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={textColor} />
      ) : (
        <Text style={[styles.label, { color: textColor }]}>
          {icon ? `${icon} ` : ''}{title}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    paddingVertical: spacing.md + 2,
    paddingHorizontal: spacing.lg + 2,
    borderRadius: radius.md,
    alignItems: 'center',
    minHeight: 48,
    justifyContent: 'center',
  },
  ghostBorder: { borderWidth: 1 },
  label: { fontSize: 16, fontWeight: '600' },
});
