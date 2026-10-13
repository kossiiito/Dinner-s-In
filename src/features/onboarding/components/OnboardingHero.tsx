import React from 'react';
import { Image, StyleSheet, View } from 'react-native';

import { radius } from '@/shared/theme/spacing';
import { heroShadow } from '@/shared/theme/shadows';
import { useAppTheme } from '@/shared/theme/ThemeProvider';

const BRAND_ICON = require('../../../../assets/icon.png');

const DEFAULT_SIZE = 260;

type Props = {
  size?: number;
};

export function OnboardingHero({ size = DEFAULT_SIZE }: Props) {
  const { scheme } = useAppTheme();

  return (
    <View style={[styles.mark, heroShadow(scheme), { width: size, height: size }]}>
      <Image
        source={BRAND_ICON}
        style={{ width: size, height: size, borderRadius: radius.xxl }}
        resizeMode="contain"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  mark: {
    borderRadius: radius.xxl,
    alignSelf: 'center',
    backgroundColor: 'transparent',
  },
});
