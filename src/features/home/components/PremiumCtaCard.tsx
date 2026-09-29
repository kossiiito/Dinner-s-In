import { MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { bg } from '@/shared/i18n/strings';
import { radius, spacing } from '@/shared/theme/spacing';
import { subtleShadow } from '@/shared/theme/shadows';
import { typography } from '@/shared/theme/typography';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';

type Props = {
  onExplore: () => void;
};

export function PremiumCtaCard({ onExplore }: Props) {
  const { palette, scheme } = useAppTheme();

  return (
    <Pressable
      onPress={onExplore}
      style={({ pressed }) => [
        styles.wrap,
        subtleShadow(scheme),
        { opacity: pressed ? 0.92 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] },
      ]}
    >
      <LinearGradient
        colors={[palette.brassSubtleStart, palette.brassSubtleMid, palette.brassSubtleEnd]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.gradient}
      >
        <MaterialCommunityIcons name="crown" size={20} color={palette.brassText} />
        <AppText style={[styles.label, { color: palette.brassText }]}>
          {bg.home.ctaPremium}
        </AppText>
      </LinearGradient>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: {
    borderRadius: radius.xl,
    overflow: 'hidden',
  },
  gradient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm + 2,
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.xl,
  },
  label: {
    ...typography.label,
    fontWeight: '700',
  },
});
