import React, { useState, type ReactNode } from 'react';
import { StyleSheet, TextInput, TextInputProps, View } from 'react-native';

import { radius, spacing } from '@/shared/theme/spacing';
import { typography } from '@/shared/theme/typography';
import { useAppTheme } from '@/shared/theme/ThemeProvider';

import { AppText } from './AppText';

type Props = TextInputProps & {
  label?: string;
  error?: string;
  trailing?: ReactNode;
};

export function Input({ label, error, style, trailing, onFocus, onBlur, ...rest }: Props) {
  const { palette } = useAppTheme();
  const [focused, setFocused] = useState(false);

  return (
    <View style={styles.wrap}>
      {label ? <AppText variant="label">{label}</AppText> : null}
      <View style={styles.field}>
        <TextInput
          placeholderTextColor={palette.textMuted}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
          style={[
            styles.input,
            trailing ? styles.inputWithTrailing : null,
            {
              color: palette.text,
              borderColor: error ? palette.danger : focused ? palette.brassMid : palette.chipBorder,
              backgroundColor: palette.cream,
            },
            style,
          ]}
          {...rest}
        />
        {trailing ? (
          <View pointerEvents="box-none" style={styles.trailing}>
            {trailing}
          </View>
        ) : null}
      </View>
      {error ? <AppText variant="caption" style={{ color: palette.danger }}>{error}</AppText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  field: { justifyContent: 'center' },
  input: {
    borderWidth: 1,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    ...typography.input,
    minHeight: 48,
  },
  inputWithTrailing: {
    paddingRight: spacing.xxxl + spacing.md,
  },
  trailing: {
    position: 'absolute',
    right: spacing.md,
    top: 0,
    bottom: 0,
    justifyContent: 'center',
  },
});
