import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { bg } from '@/shared/i18n/strings';
import { radius, spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';

const MIN_SERVINGS = 1;
const MAX_SERVINGS = 12;

type Props = {
  value: number;
  onChange: (value: number) => void;
};

export function ServingsStepper({ value, onChange }: Props) {
  const { palette, scheme } = useAppTheme();
  const atMin = value <= MIN_SERVINGS;
  const atMax = value >= MAX_SERVINGS;

  return (
    <View
      accessibilityRole="adjustable"
      accessibilityLabel={bg.suggestions.servings}
      accessibilityValue={{ min: MIN_SERVINGS, max: MAX_SERVINGS, now: value, text: String(value) }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(event) => {
        const delta = event.nativeEvent.actionName === 'increment' ? 1 : -1;
        const next = Math.min(MAX_SERVINGS, Math.max(MIN_SERVINGS, value + delta));
        if (next !== value) onChange(next);
      }}
      style={[
        styles.row,
        { backgroundColor: scheme === 'dark' ? palette.border : palette.cream },
      ]}
    >
      <Pressable
        onPress={() => onChange(value - 1)}
        disabled={atMin}
        accessibilityRole="button"
        accessibilityLabel={`${bg.suggestions.servings}, decrease`}
        accessibilityState={{ disabled: atMin }}
        hitSlop={spacing.xs}
        style={({ pressed }) => [styles.step, { opacity: atMin ? 0.35 : pressed ? 0.7 : 1 }]}
      >
        <Ionicons name="remove" size={22} color={palette.text} />
      </Pressable>
      <AppText style={[styles.value, { color: palette.text }]}>
        {bg.suggestions.servingsCount.replace('{count}', String(value))}
      </AppText>
      <Pressable
        onPress={() => onChange(value + 1)}
        disabled={atMax}
        accessibilityRole="button"
        accessibilityLabel={`${bg.suggestions.servings}, increase`}
        accessibilityState={{ disabled: atMax }}
        hitSlop={spacing.xs}
        style={({ pressed }) => [styles.step, { opacity: atMax ? 0.35 : pressed ? 0.7 : 1 }]}
      >
        <Ionicons name="add" size={22} color={palette.text} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 56,
    borderRadius: radius.lg,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.xs,
  },
  step: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  value: {
    flex: 1,
    textAlign: 'center',
    fontSize: 20,
    fontWeight: '700',
    lineHeight: 26,
  },
});
