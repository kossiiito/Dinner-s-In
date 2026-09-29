import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { bg } from '@/shared/i18n/strings';
import { radius, spacing } from '@/shared/theme/spacing';
import { heroShadow } from '@/shared/theme/shadows';
import { typography } from '@/shared/theme/typography';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';

type Props = {
  onSeeSuggestions: () => void;
};

export function HeroCard({ onSeeSuggestions }: Props) {
  const { palette, scheme } = useAppTheme();

  return (
    <View style={[styles.wrap, heroShadow(scheme)]}>
      <LinearGradient
        colors={[palette.heroGradientStart, palette.heroGradientMid, palette.heroGradientEnd]}
        locations={[0, 0.45, 1]}
        start={{ x: 0.5, y: 1 }}
        end={{ x: 0.5, y: 0 }}
        style={styles.gradient}
      >
        <View style={styles.content}>
          <AppText style={styles.heroTitle}>{bg.home.hero}</AppText>
        </View>

        <Pressable
          onPress={onSeeSuggestions}
          style={({ pressed }) => [
            styles.ctaWrap,
            { opacity: pressed ? 0.92 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] },
          ]}
        >
          <LinearGradient
            colors={[palette.brassLight, palette.brassMid, palette.brassDark]}
            locations={[0, 0.45, 1]}
            start={{ x: 0.5, y: 0 }}
            end={{ x: 0.5, y: 1 }}
            style={styles.cta}
          >
            <Ionicons name="sparkles" size={16} color="#FFFFFF" />
            <AppText style={styles.ctaText}>{bg.home.ctaSuggestions}</AppText>
          </LinearGradient>
        </Pressable>
      </LinearGradient>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    borderRadius: radius.xxl,
    overflow: 'hidden',
  },
  gradient: {
    padding: spacing.xl,
    position: 'relative',
  },
  content: {
    alignItems: 'center',
    gap: spacing.sm,
  },
  heroTitle: {
    ...typography.hero,
    color: '#FFFFFF',
    textAlign: 'center',
  },
  ctaWrap: {
    marginTop: spacing.xl,
  },
  cta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    borderRadius: radius.pill,
    paddingVertical: spacing.md + 2,
    paddingHorizontal: spacing.xl,
  },
  ctaText: {
    ...typography.button,
    color: '#FFFFFF',
  },
});
