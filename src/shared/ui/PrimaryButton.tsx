import React from 'react';
import {
  ActivityIndicator,
  Image,
  ImageSourcePropType,
  Pressable,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { radius, spacing } from '@/shared/theme/spacing';
import { typography } from '@/shared/theme/typography';
import { useAppTheme } from '../theme/ThemeProvider';

type Props = {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'accent' | 'brass';
  style?: ViewStyle;
  loading?: boolean;
  disabled?: boolean;
  icon?: string;
  iconName?: React.ComponentProps<typeof Ionicons>['name'];
  iconImageSource?: ImageSourcePropType;
  compact?: boolean;
};

export function PrimaryButton({
  title,
  onPress,
  variant = 'primary',
  style,
  loading,
  disabled,
  icon,
  iconName,
  iconImageSource,
  compact,
}: Props) {
  const { palette } = useAppTheme();
  const isPrimary = variant === 'primary';
  const isAccent = variant === 'accent' || variant === 'brass';
  const isSecondary = variant === 'secondary';
  const isGhost = variant === 'ghost';

  const bg = isPrimary
    ? palette.primary
    : isAccent
      ? palette.brassMid
      : isSecondary
        ? palette.cream
        : 'transparent';
  const border = isSecondary ? palette.chipBorder : 'transparent';
  const textColor = isPrimary || isAccent ? '#FFFFFF' : palette.text;

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled || loading), busy: Boolean(loading) }}
      accessibilityLabel={title}
      style={({ pressed }) => [
        styles.base,
        styles.pill,
        compact ? styles.compact : null,
        {
          backgroundColor: bg,
          borderColor: border,
          opacity: disabled ? 0.5 : pressed ? 0.88 : 1,
          transform: [{ scale: pressed && !disabled ? 0.98 : 1 }],
        },
        isSecondary && styles.secondaryBorder,
        isGhost && styles.ghost,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={textColor} />
      ) : (
        <View style={styles.labelRow}>
          {iconImageSource ? (
            <Image
              source={iconImageSource}
              style={styles.iconImage}
              resizeMode="contain"
            />
          ) : iconName ? (
            <Ionicons name={iconName} size={18} color={textColor} />
          ) : null}
          <Text style={[styles.label, { color: textColor }]}>
            {icon ? `${icon} ` : ''}
            {title}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
    minHeight: 44,
    justifyContent: 'center',
  },
  pill: {
    borderRadius: radius.pill,
  },
  compact: {
    minHeight: 44,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  secondaryBorder: { borderWidth: 1 },
  ghost: { borderWidth: 0 },
  label: typography.button,
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  iconImage: {
    width: 20,
    height: 25,
  },
});
