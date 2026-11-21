import React, { createContext, useContext, useMemo } from 'react';
import { useColorScheme, type ColorSchemeName } from 'react-native';

import { useSettingsStore } from '../storage/settingsStore';
import { ColorScheme, navigationTheme, palettes } from './colors';

type Palette = (typeof palettes)[ColorScheme];

type ThemeContextValue = {
  scheme: ColorScheme;
  palette: Palette;
  navTheme: ReturnType<typeof navigationTheme>;
};

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

function resolveScheme(pref: 'system' | 'light' | 'dark', system: ColorSchemeName | null): ColorScheme {
  if (pref === 'light' || pref === 'dark') return pref;
  return system === 'dark' ? 'dark' : 'light';
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const system = useColorScheme();
  const themePref = useSettingsStore((s) => s.theme);
  const scheme = resolveScheme(themePref, system);

  const value = useMemo<ThemeContextValue>(
    () => ({
      scheme,
      palette: palettes[scheme],
      navTheme: navigationTheme(scheme),
    }),
    [scheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useAppTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useAppTheme must be used within ThemeProvider');
  }
  return ctx;
}
