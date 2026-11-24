import React from 'react';
import { StyleSheet, Text as RNText, TextProps } from 'react-native';

import { typography } from '@/shared/theme/typography';
import { useAppTheme } from '@/shared/theme/ThemeProvider';

type Props = TextProps & {
  variant?:
    | 'title'
    | 'subtitle'
    | 'body'
    | 'muted'
    | 'label'
    | 'cardTitle'
    | 'meta'
    | 'caption'
    | 'emphasis'
    | 'captionStrong';
};

export function AppText({ variant = 'body', style, ...rest }: Props) {
  const { palette } = useAppTheme();

  const variantStyle = {
    title: { ...typography.title, color: palette.text },
    subtitle: { ...typography.subtitle, color: palette.text },
    body: { ...typography.body, color: palette.text },
    muted: { ...typography.body, color: palette.textMuted },
    label: { ...typography.label, color: palette.text },
    cardTitle: { ...typography.cardTitle, color: palette.text },
    meta: { ...typography.meta, color: palette.textMuted },
    caption: { ...typography.caption, color: palette.textMuted },
    emphasis: { ...typography.emphasis, color: palette.text },
    captionStrong: { ...typography.captionStrong, color: palette.text },
  }[variant];

  return <RNText style={[styles.base, variantStyle, style]} {...rest} />;
}

const styles = StyleSheet.create({
  base: {},
});
