import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { bg } from '@/shared/i18n/strings';
import { spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';

type Props = {
  onExplore: () => void;
};

export function PremiumCtaCard({ onExplore }: Props) {
  const { palette } = useAppTheme();

  return (
    <Pressable
      onPress={onExplore}
      accessibilityRole="button"
      accessibilityLabel={bg.home.ctaPremium}
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.7 : 1 }]}
    >
      <MaterialCommunityIcons name="crown" size={20} color={palette.brassText} />
      <AppText variant="label" style={[styles.label, { color: palette.brassText }]}>
        {bg.home.ctaPremium}
      </AppText>
      <Ionicons name="chevron-forward" size={18} color={palette.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  label: {
    flex: 1,
  },
});
