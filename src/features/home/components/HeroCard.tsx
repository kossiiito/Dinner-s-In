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
    <LinearGradient
      colors={[palette.heroGradientStart, palette.heroGradientMid, palette.heroGradientEnd]}
      locations={[0, 0.55, 1]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[styles.wrap, heroShadow(scheme)]}
    >
      <View style={styles.content}>
        <AppText style={styles.heroTitle}>{bg.home.hero}</AppText>
      </View>

      <Pressable
        onPress={onSeeSuggestions}
        accessibilityRole="button"
        accessibilityLabel={bg.home.ctaSuggestions}
        style={({ pressed }) => [
          styles.cta,
          {
            backgroundColor: '#FFFFFF',
            opacity: pressed ? 0.92 : 1,
            transform: [{ scale: pressed ? 0.98 : 1 }],
          },
        ]}
      >
        <Ionicons name="sparkles" size={16} color={palette.primary} />
        <AppText style={[styles.ctaText, { color: palette.primary }]}>{bg.home.ctaSuggestions}</AppText>
      </Pressable>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  wrap: {
    borderRadius: radius.lg,
    overflow: 'hidden',
    padding: spacing.xl,
  },
  content: {
    alignItems: 'center',
  },
  heroTitle: {
    ...typography.hero,
    color: '#FFFFFF',
    textAlign: 'center',
  },
  cta: {
    marginTop: spacing.xl,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    borderRadius: radius.pill,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  ctaText: {
    ...typography.button,
  },
});
