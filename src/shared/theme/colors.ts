import { DarkTheme as NavDark, DefaultTheme as NavLight, Theme } from '@react-navigation/native';

export type ColorScheme = 'light' | 'dark';

// MealBuddy brand palette — one terracotta accent, fresh-green success.
// Dark background uses Tailwind's slate-900/800 scale
// (#0F172A / #1E293B) rather than a warm near-black: the surface/card and
// text values in the spec are already slate-family hex codes, so slate-900
// keeps the whole dark theme on one coherent cool-neutral scale instead of
// mixing a warm-black background with cool-slate cards.
export const palettes = {
  light: {
    background: '#FBF9F7',
    card: '#FFFFFF',
    surface: '#FFFFFF',
    text: '#1E293B',
    textMuted: '#5A6474',
    border: '#EFECE6',
    primary: '#BA5430',
    primaryContrast: '#FFFFFF',
    primaryMuted: '#FDF1EB',
    accent: '#64748B',
    danger: '#C62828',
    warningSurface: '#FEECEB',
    warningText: '#C62828',
    success: '#3A7536',
    heroGradientStart: '#A8502F',
    heroGradientMid: '#C86240',
    heroGradientEnd: '#CF6E48',
    cream: '#F5F1EC',
    brassLight: '#D4896A',
    brassMid: '#C86240',
    brassDark: '#A8502F',
    brassText: '#7A3D22',
    brassSubtleStart: '#F7DFCB',
    brassSubtleMid: '#F0C7A8',
    brassSubtleEnd: '#E5AC85',
    chipIcon: '#64748B',
    chipBorder: 'rgba(142, 164, 181, 0.28)',
    silverBadgeStart: '#FFFFFF',
    silverBadgeMid: '#E8E8E8',
    silverBadgeEnd: '#D0D0D0',
    metallicStart: '#F5F5F5',
    metallicEnd: '#C8C8C8',
    heroShadow: '#C86240',
    cardShadowOpacity: 0.06,
    onGradient: '#FFFFFF',
    scrim: 'rgba(15, 23, 42, 0.45)',
    scrimBlur: 'rgba(15, 23, 42, 0.28)',
    pressedOverlay: '#F5F1EC',
  },
  dark: {
    background: '#0F172A',
    card: '#1E293B',
    surface: '#1E293B',
    text: '#F8FAFC',
    textMuted: '#94A3B8',
    border: '#334155',
    primary: '#D97757',
    primaryContrast: '#0F172A',
    primaryMuted: '#3D2A22',
    accent: '#94A3B8',
    danger: '#FF6B6B',
    warningSurface: '#3A2224',
    warningText: '#FF8A8A',
    success: '#7BC275',
    heroGradientStart: '#9A4A2C',
    heroGradientMid: '#C86240',
    heroGradientEnd: '#D97757',
    cream: '#0F172A',
    brassLight: '#E8A47D',
    brassMid: '#D97757',
    brassDark: '#A8502F',
    brassText: '#F3C9B0',
    brassSubtleStart: '#3D2A1E',
    brassSubtleMid: '#4A3020',
    brassSubtleEnd: '#5C3A26',
    chipIcon: '#94A3B8',
    chipBorder: 'rgba(142, 164, 181, 0.22)',
    silverBadgeStart: '#4A4A4A',
    silverBadgeMid: '#3A3A3A',
    silverBadgeEnd: '#2A2A2A',
    metallicStart: '#4A4A4A',
    metallicEnd: '#2A2A2A',
    heroShadow: '#000000',
    cardShadowOpacity: 0.35,
    onGradient: '#FFFFFF',
    scrim: 'rgba(0, 0, 0, 0.45)',
    scrimBlur: 'rgba(0, 0, 0, 0.45)',
    pressedOverlay: 'rgba(255, 255, 255, 0.08)',
  },
} as const;

export type AppPalette = (typeof palettes)['light'];

// The native splash background (app.json -> expo-splash-screen) is a fixed
// terracotta in both light and dark mode, so it must not be read from the
// active palette (dark.primary is a lighter tint). The JS splash reuses this
// exact value so the native -> JS handoff shows no colour shift or flash.
export const SPLASH_BACKGROUND = '#C86240';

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
