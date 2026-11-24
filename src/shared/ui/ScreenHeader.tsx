import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import React from 'react';
import { Pressable, StyleSheet, View, ViewStyle } from 'react-native';

import { bg } from '@/shared/i18n/strings';
import { spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';

import { AppText } from './AppText';

type Props = {
  title?: string;
  subtitle?: string;
  showBack?: boolean;
  onBack?: () => void;
  right?: React.ReactNode;
  style?: ViewStyle;
};

/**
 * Back control plus the screen name for pushed routes. Tab screens omit this
 * title because the tab bar already names them.
 */
export function ScreenHeader({ title, subtitle, showBack = false, onBack, right, style }: Props) {
  const navigation = useNavigation();
  const { palette } = useAppTheme();

  if (!showBack && !title && !subtitle && !right) {
    return null;
  }

  const handleBack = () => {
    if (onBack) onBack();
    else if (navigation.canGoBack()) navigation.goBack();
  };

  return (
    <View style={[styles.row, style]}>
      {showBack ? (
        <Pressable
          onPress={handleBack}
          hitSlop={12}
          style={({ pressed }) => [styles.backBtn, { opacity: pressed ? 0.7 : 1 }]}
          accessibilityRole="button"
          accessibilityLabel={bg.common.goBack}
        >
          <Ionicons name="chevron-back" size={24} color={palette.text} />
        </Pressable>
      ) : null}
      {title || subtitle ? (
        <View style={styles.textWrap}>
          {title ? <AppText variant="subtitle">{title}</AppText> : null}
          {subtitle ? <AppText variant="caption">{subtitle}</AppText> : null}
        </View>
      ) : (
        <View style={styles.spacer} />
      )}
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.sm,
    gap: spacing.md,
  },
  backBtn: {
    marginTop: 2,
  },
  textWrap: {
    flex: 1,
    gap: spacing.xs,
  },
  spacer: {
    flex: 1,
  },
});
