import { DarkTheme as NavDark, DefaultTheme as NavLight, Theme } from '@react-navigation/native';

export type ColorScheme = 'light' | 'dark';

export const palettes = {
  light: {
    background: '#F4F6F8',
    card: '#FFFFFF',
    text: '#141820',
    textMuted: '#5A6270',
    border: '#E2E6EC',
    primary: '#1B7A5C',
    primaryContrast: '#FFFFFF',
    primaryMuted: '#E8F5F0',
    accent: '#D4843A',
    danger: '#C62828',
    success: '#2E7D4F',
    heroGradientStart: '#1B7A5C',
    heroGradientEnd: '#2A9D74',
  },
  dark: {
    background: '#0C0F14',
    card: '#161B24',
    text: '#F0F3F8',
    textMuted: '#9AA3B2',
    border: '#252D3A',
    primary: '#3DD6A8',
    primaryContrast: '#0A0E12',
    primaryMuted: '#1A2E28',
    accent: '#E8A55C',
    danger: '#FF6B6B',
    success: '#5FD49A',
    heroGradientStart: '#1A4D3E',
    heroGradientEnd: '#2A7A5E',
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
