import React from 'react';
import { ActivityIndicator, Image, StyleSheet, View } from 'react-native';

import { bg } from '@/shared/i18n/strings';
import { SPLASH_BACKGROUND } from '@/shared/theme/colors';
import { spacing } from '@/shared/theme/spacing';

const FOX_SPLASH = require('../../../assets/splash.png');

type LoadingScreenProps = {
  // Fired once the artwork has been decoded and laid out. The caller uses this
  // to hide the native splash only after this screen can actually paint, so the
  // handoff never exposes a blank frame.
  onArtworkReady?: () => void;
};

// Android 12+ renders the native splash as a small centred icon and cannot show
// a full-bleed image, so the fullscreen MealBuddy artwork is drawn here instead
// while auth/onboarding state resolves.
export function LoadingScreen({ onArtworkReady }: LoadingScreenProps) {
  return (
    <View style={styles.root}>
      <Image
        source={FOX_SPLASH}
        style={styles.artwork}
        resizeMode="contain"
        accessibilityLabel={bg.common.loading}
        onLoadEnd={onArtworkReady}
      />
      <View style={styles.spinnerWrap}>
        <ActivityIndicator color="#FFFFFF" size="large" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: SPLASH_BACKGROUND },
  // Keep the complete portrait artwork inside the available viewport. The
  // matching terracotta background fills any aspect-ratio differences.
  artwork: StyleSheet.absoluteFillObject,
  spinnerWrap: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'flex-end',
    // Clears the gesture bar / home indicator without needing safe-area insets,
    // which are not guaranteed to be measured on the very first frame.
    paddingBottom: spacing.xxxl * 2,
  },
});
