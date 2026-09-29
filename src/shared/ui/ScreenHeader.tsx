import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import React from 'react';
import { Pressable, StyleSheet, View, ViewStyle } from 'react-native';

import { spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';

import { AppText } from './AppText';

type Props = {
  subtitle?: string;
  showBack?: boolean;
  onBack?: () => void;
  right?: React.ReactNode;
  style?: ViewStyle;
};

/**
 * Minimal screen header: only renders a back button (when applicable) and an
 * optional concise context. Page-name titles are intentionally omitted —
 * the bottom tab bar and More menu already communicate where the user is.
 */
export function ScreenHeader({ subtitle, showBack = false, onBack, right, style }: Props) {
  const navigation = useNavigation();
  const { palette } = useAppTheme();

  if (!showBack && !subtitle && !right) {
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
          accessibilityLabel="Go back"
        >
          <Ionicons name="chevron-back" size={24} color={palette.text} />
        </Pressable>
      ) : null}
      {subtitle ? (
        <View style={styles.textWrap}>
          <AppText variant="caption">{subtitle}</AppText>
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
