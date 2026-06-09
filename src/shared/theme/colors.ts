import { DarkTheme as NavDark, DefaultTheme as NavLight, Theme } from '@react-navigation/native';

export type ColorScheme = 'light' | 'dark';

export const palettes = {
  light: {
    background: '#F6F4F1',
    card: '#FFFFFF',
    text: '#1B1B1F',
    textMuted: '#5C5F66',
    border: '#E3E1DC',
    primary: '#2F6F5E',
    primaryContrast: '#FFFFFF',
    accent: '#C47A3A',
    danger: '#B42318',
    success: '#2E7D32',
  },
  dark: {
    background: '#0E1116',
    card: '#171B22',
    text: '#F2F4F8',
    textMuted: '#A7ADB8',
    border: '#262B35',
    primary: '#4FB79A',
    primaryContrast: '#0B0F14',
    accent: '#E2A46D',
    danger: '#F97066',
    success: '#6FCF97',
  },
} as const;

export type AppPalette = (typeof palettes)['light'];

export function navigationTheme(scheme: ColorScheme): Theme {
  const p = palettes[scheme];
  const base = scheme === 'dark' ? NavDark : NavLight;
  return {
    ...base,
    colors: {
      ...base.colors,
      primary: p.primary,
      background: p.background,
      card: p.card,
      text: p.text,
      border: p.border,
      notification: p.accent,
    },
  };
}
