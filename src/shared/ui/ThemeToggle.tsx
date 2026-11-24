import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { bg } from '@/shared/i18n/strings';
import { useSettingsStore } from '@/shared/storage/settingsStore';
import { radius } from '@/shared/theme/spacing';
import { subtleShadow } from '@/shared/theme/shadows';
import { useAppTheme } from '@/shared/theme/ThemeProvider';

export function ThemeToggle() {
  const { scheme, palette } = useAppTheme();
  const setTheme = useSettingsStore((s) => s.setTheme);
  const isDark = scheme === 'dark';

  const toggle = () => {
    setTheme(isDark ? 'light' : 'dark');
  };

  return (
    <Pressable
      onPress={toggle}
      accessibilityRole="button"
      accessibilityLabel={isDark ? bg.common.switchToLight : bg.common.switchToDark}
      style={({ pressed }) => [
        styles.btn,
        subtleShadow(scheme),
        {
          backgroundColor: isDark ? palette.surface : palette.cream,
          opacity: pressed ? 0.88 : 1,
          transform: [{ scale: pressed ? 0.95 : 1 }],
        },
      ]}
    >
      <Ionicons
        name={isDark ? 'sunny' : 'moon'}
        size={20}
        color={isDark ? palette.brassLight : palette.primary}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
