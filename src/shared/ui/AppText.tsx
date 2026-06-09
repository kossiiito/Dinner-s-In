import React from 'react';
import { StyleSheet, Text as RNText, TextProps } from 'react-native';

import { useAppTheme } from '../theme/ThemeProvider';

type Props = TextProps & {
  variant?: 'title' | 'body' | 'muted';
};

export function AppText({ variant = 'body', style, ...rest }: Props) {
  const { palette } = useAppTheme();
  const color = variant === 'muted' ? palette.textMuted : palette.text;
  const fontSize = variant === 'title' ? 22 : 16;
  const fontWeight = variant === 'title' ? '700' : '400';
  return <RNText style={[styles.base, { color, fontSize, fontWeight }, style]} {...rest} />;
}

const styles = StyleSheet.create({
  base: {
    lineHeight: 22,
  },
});
