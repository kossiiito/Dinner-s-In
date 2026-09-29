import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { bg } from '@/shared/i18n/strings';
import { radius, spacing } from '@/shared/theme/spacing';
import { cardShadow } from '@/shared/theme/shadows';
import { typography } from '@/shared/theme/typography';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';

type Props = {
  count: number;
  onAdd: () => void;
};

export function PantrySummaryCard({ count, onAdd }: Props) {
  const { palette, scheme } = useAppTheme();

  const countLabel =
    count === 0
      ? bg.home.emptyPantry
      : `${count} ${bg.home.items}`;

  return (
    <View
      style={[
        styles.card,
        cardShadow(scheme),
        { backgroundColor: palette.surface, borderColor: palette.chipBorder },
      ]}
    >
      <View style={styles.iconWrap}>
        <AppText style={styles.pantryEmoji}>🥫</AppText>
      </View>

      <View style={styles.textCol}>
        <AppText variant="subtitle" style={styles.title}>
          {bg.home.pantryStats}
        </AppText>
        <AppText variant="muted" style={styles.subtitle}>
          {countLabel}
        </AppText>
      </View>

      <Pressable
        onPress={onAdd}
        accessibilityRole="button"
        accessibilityLabel="Add item to pantry"
        style={({ pressed }) => [
          styles.plusWrap,
          cardShadow(scheme),
          {
            opacity: pressed ? 0.9 : 1,
            transform: [{ scale: pressed ? 0.95 : 1 }],
          },
        ]}
      >
        <LinearGradient
          colors={[palette.metallicStart, palette.metallicEnd]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.plusBtn}
        >
          <Ionicons name="add" size={22} color={palette.text} />
        </LinearGradient>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    borderRadius: radius.xl,
    borderWidth: 1,
    padding: spacing.lg,
  },
  iconWrap: {
    width: 56,
    height: 56,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pantryEmoji: {
    fontSize: 40,
    lineHeight: 48,
  },
  textCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  title: {
    ...typography.subtitle,
    fontWeight: '700',
  },
  subtitle: {
    ...typography.caption,
  },
  plusWrap: {
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  plusBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
