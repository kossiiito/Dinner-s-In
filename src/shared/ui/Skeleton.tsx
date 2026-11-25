import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View, ViewStyle } from 'react-native';

import { bg } from '@/shared/i18n/strings';
import { radius, spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { Card } from '@/shared/ui/Card';

type Props = {
  width?: number | `${number}%`;
  height?: number;
  style?: ViewStyle;
  borderRadius?: number;
};

export function Skeleton({ width = '100%', height = 16, style, borderRadius = radius.sm }: Props) {
  const { palette } = useAppTheme();
  const opacity = useRef(new Animated.Value(0.4)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.4, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);

  return (
    <Animated.View
      style={[
        styles.base,
        { width, height, borderRadius, backgroundColor: palette.border, opacity },
        style,
      ]}
    />
  );
}

/** Placeholder block lines, for use inside an existing card. */
export function SkeletonLines() {
  return (
    <View accessible accessibilityLabel={bg.common.loading} style={styles.lines}>
      <Skeleton height={24} width="60%" />
      <Skeleton />
      <Skeleton width="80%" />
    </View>
  );
}

export function SkeletonCard() {
  return (
    <Card>
      <SkeletonLines />
    </Card>
  );
}

const styles = StyleSheet.create({
  base: {},
  lines: { gap: spacing.sm },
});
