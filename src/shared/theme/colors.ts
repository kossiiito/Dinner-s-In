import { DarkTheme as NavDark, DefaultTheme as NavLight, Theme } from '@react-navigation/native';

export type ColorScheme = 'light' | 'dark';

// MealBuddy brand palette — one terracotta accent, fresh-green success.
// Dark mode uses a warm charcoal scale rather than cool slate, so it matches the
// warm light theme and the terracotta accent does not clash with a blue ground.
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
    heroGradientStart: '#96431F',
    heroGradientMid: '#AA4C2A',
    heroGradientEnd: '#BA5430',
    cream: '#F5F1EC',
    brassLight: '#BA5430',
    brassMid: '#BA5430',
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
    heroShadow: '#BA5430',
    cardShadowOpacity: 0.06,
    onGradient: '#FFFFFF',
    scrim: 'rgba(15, 23, 42, 0.45)',
    scrimBlur: 'rgba(15, 23, 42, 0.28)',
    pressedOverlay: '#F5F1EC',
  },
  dark: {
    background: '#141210',
    card: '#201C19',
    surface: '#201C19',
    text: '#F4EEE8',
    textMuted: '#A99F96',
    border: '#383029',
    primary: '#CC6B4A',
    primaryContrast: '#1A0F0A',
    primaryMuted: '#3A261D',
    accent: '#A99F96',
    danger: '#FF6B6B',
    warningSurface: '#3B2220',
    warningText: '#FF9585',
    success: '#8CC783',
    heroGradientStart: '#8E4428',
    heroGradientMid: '#C2603E',
    heroGradientEnd: '#CC6B4A',
    cream: '#141210',
    brassLight: '#CC6B4A',
    brassMid: '#CC6B4A',
    brassDark: '#A8502F',
    brassText: '#E09A7E',
    brassSubtleStart: '#3D2A1E',
    brassSubtleMid: '#4A3020',
    brassSubtleEnd: '#5C3A26',
    chipIcon: '#A99F96',
    chipBorder: 'rgba(214, 190, 170, 0.24)',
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
