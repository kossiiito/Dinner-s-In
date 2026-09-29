import React from 'react';
import { Image, StyleSheet, View } from 'react-native';

import { radius, spacing } from '@/shared/theme/spacing';
import { heroShadow } from '@/shared/theme/shadows';
import { useAppTheme } from '@/shared/theme/ThemeProvider';

const BRAND_ICON = require('../../../../assets/icon.png');

const DEFAULT_SIZE = 260;

type Props = {
  size?: number;
};

export function OnboardingHero({ size = DEFAULT_SIZE }: Props) {
  const { scheme, palette } = useAppTheme();
  const frameSize = size + spacing.lg * 2;

  return (
    <View
      style={[
        styles.frame,
        heroShadow(scheme),
        {
          backgroundColor: palette.primaryMuted,
          width: frameSize,
          height: frameSize,
        },
      ]}
    >
      <Image source={BRAND_ICON} style={{ width: size, height: size }} resizeMode="contain" />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    borderRadius: radius.xxl,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    padding: spacing.lg,
  },
});
