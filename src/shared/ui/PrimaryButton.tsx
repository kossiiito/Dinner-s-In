import React from 'react';
import { Pressable, StyleSheet, Text, ViewStyle } from 'react-native';

import { useAppTheme } from '../theme/ThemeProvider';

type Props = {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'ghost';
  style?: ViewStyle;
};

export function PrimaryButton({ title, onPress, variant = 'primary', style }: Props) {
  const { palette } = useAppTheme();
  const isPrimary = variant === 'primary';
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        {
          backgroundColor: isPrimary ? palette.primary : 'transparent',
          borderColor: isPrimary ? palette.primary : palette.border,
          opacity: pressed ? 0.9 : 1,
        },
        !isPrimary && styles.ghostBorder,
        style,
      ]}
    >
      <Text style={[styles.label, { color: isPrimary ? palette.primaryContrast : palette.text }]}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    paddingVertical: 14,
    paddingHorizontal: 18,
    borderRadius: 12,
    alignItems: 'center',
  },
  ghostBorder: {
    borderWidth: 1,
  },
  label: {
    fontSize: 16,
    fontWeight: '600',
  },
});
