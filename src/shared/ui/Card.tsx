import React from 'react';
import { Pressable, StyleSheet, View, ViewProps, ViewStyle } from 'react-native';

import { radius, spacing } from '@/shared/theme/spacing';
import { cardShadow } from '@/shared/theme/shadows';
import { useAppTheme } from '@/shared/theme/ThemeProvider';

type Props = {
  children: React.ReactNode;
  onPress?: () => void;
  style?: ViewStyle;
  elevated?: boolean;
  onLayout?: ViewProps['onLayout'];
  testID?: string;
};

export function Card({ children, onPress, style, elevated = true, onLayout, testID }: Props) {
  const { palette, scheme } = useAppTheme();
  const content = (
    <View
      onLayout={onLayout}
      testID={testID}
      style={[
        styles.card,
        elevated ? cardShadow(scheme) : null,
        {
          backgroundColor: palette.card,
          borderColor: palette.border,
        },
        style,
      ]}
    >
      {children}
    </View>
  );

  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [{ opacity: pressed ? 0.92 : 1 }]}
        accessibilityRole="button"
      >
        {content}
      </Pressable>
    );
  }
  return content;
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: spacing.lg,
  },
});
