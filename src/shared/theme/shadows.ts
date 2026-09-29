import { ViewStyle } from 'react-native';

import { ColorScheme } from './colors';
import { palettes } from './colors';

export function cardShadow(scheme: ColorScheme): ViewStyle {
  const opacity = palettes[scheme].cardShadowOpacity;
  return {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: opacity,
    shadowRadius: 24,
    elevation: scheme === 'light' ? 4 : 8,
  };
}

export function heroShadow(scheme: ColorScheme): ViewStyle {
  return {
    shadowColor: palettes[scheme].heroShadow,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: scheme === 'light' ? 0.25 : 0.45,
    shadowRadius: 32,
    elevation: 8,
  };
}

export function subtleShadow(scheme: ColorScheme): ViewStyle {
  return {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: scheme === 'light' ? 0.08 : 0.25,
    shadowRadius: 8,
    elevation: 2,
  };
}
