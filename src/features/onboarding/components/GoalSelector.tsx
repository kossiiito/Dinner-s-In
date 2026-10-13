import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { canonicalGoals, ONBOARDING_GOALS, type GoalId } from '@/features/onboarding/goals';
import { bg } from '@/shared/i18n/strings';
import { radius, spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';

type Props = {
  value: readonly string[];
  onChange: (goals: string[]) => void;
};

export function GoalSelector({ value, onChange }: Props) {
  const { palette } = useAppTheme();
  const selected = new Set(canonicalGoals(value));

  function toggle(id: GoalId) {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange(canonicalGoals([...next]));
  }

  return (
    <View style={styles.wrap}>
      <AppText variant="muted">{bg.onboarding.goalsSub}</AppText>
      <View style={styles.grid}>
        {ONBOARDING_GOALS.map((goal) => {
          const active = selected.has(goal.id);
          return (
            <Pressable
              key={goal.id}
              onPress={() => toggle(goal.id)}
              accessibilityRole="checkbox"
              accessibilityState={{ selected: active }}
              accessibilityLabel={goal.label}
              style={({ pressed }) => [
                styles.card,
                {
                  borderColor: active ? palette.primary : palette.border,
                  backgroundColor: active ? palette.primaryMuted : palette.card,
                  opacity: pressed ? 0.9 : 1,
                  transform: [{ scale: pressed ? 0.98 : 1 }],
                },
              ]}
            >
              {active ? (
                <Ionicons
                  name="checkmark-circle"
                  size={18}
                  color={palette.primary}
                  style={styles.check}
                />
              ) : null}
              <Ionicons name={goal.icon} size={28} color={active ? palette.primary : palette.text} />
              <AppText variant="label">{goal.label}</AppText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.lg },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: spacing.md,
  },
  card: {
    width: '48%',
    minHeight: spacing.xxxl * 2 + spacing.xxl,
    borderRadius: radius.lg,
    borderWidth: 2,
    padding: spacing.md,
    justifyContent: 'center',
    gap: spacing.sm,
    position: 'relative',
  },
  check: {
    position: 'absolute',
    top: spacing.sm,
    right: spacing.sm,
  },
});
