import { ViewStyle } from 'react-native';

import { ColorScheme } from './colors';
import { palettes } from './colors';

export function cardShadow(scheme: ColorScheme): ViewStyle {
  if (scheme === 'light') {
    return {
      shadowColor: '#1A1008',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.04,
      shadowRadius: 12,
      elevation: 2,
    };
  }

  return {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: palettes.dark.cardShadowOpacity,
    shadowRadius: 24,
    elevation: 8,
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
