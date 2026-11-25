import { Ionicons } from '@expo/vector-icons';
import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import {
  cookTimerId,
  formatClock,
  formatDurationLabel,
  remainingSeconds,
  type CookTimers,
} from '@/features/cookMode/utils/cookTimers';
import { parseStepDurations } from '@/features/cookMode/utils/parseDurations';
import { bg } from '@/shared/i18n/strings';
import { radius, spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { typography } from '@/shared/theme/typography';
import { AppText } from '@/shared/ui/AppText';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';

type Props = {
  step: string;
  stepIndex: number;
  width: number;
  /** Only the visible page is exposed to screen readers. */
  active: boolean;
  timers: CookTimers;
  now: number;
  notificationsOff: boolean;
  onStartTimer: (id: string, stepIndex: number, seconds: number) => void;
  onStopTimer: (id: string) => void;
};

export function CookStepPage({
  step,
  stepIndex,
  width,
  active,
  timers,
  now,
  notificationsOff,
  onStartTimer,
  onStopTimer,
}: Props) {
  const { palette } = useAppTheme();
  const durations = useMemo(() => parseStepDurations(step), [step]);

  return (
    <View
      style={{ width }}
      accessibilityElementsHidden={!active}
      importantForAccessibility={active ? 'auto' : 'no-hide-descendants'}
    >
      <ScrollView contentContainerStyle={styles.content}>
        <AppText variant="body" style={typography.cookStep}>
          {step}
        </AppText>

        {durations.map((duration, durationIndex) => {
          const id = cookTimerId(stepIndex, durationIndex);
          const timer = timers[id];
          const label = formatDurationLabel(duration.seconds);

          if (timer?.status === 'running') {
            const remaining = formatClock(remainingSeconds(timer, now));
            return (
              <View
                key={id}
                style={[styles.timerCard, { backgroundColor: palette.card, borderColor: palette.border }]}
              >
                <Ionicons name="timer-outline" size={24} color={palette.primary} />
                <AppText
                  variant="body"
                  style={[typography.cookStep, styles.clock]}
                  accessibilityRole="timer"
                  accessibilityLabel={bg.cookMode.timerLeft
                    .replace('{duration}', label)
                    .replace('{remaining}', remaining)}
                >
                  {remaining}
                </AppText>
                <PrimaryButton
                  title={bg.cookMode.stop}
                  accessibilityLabel={bg.cookMode.stopTimer.replace('{duration}', label)}
                  variant="ghost"
                  iconName="stop-circle-outline"
                  compact
                  onPress={() => onStopTimer(id)}
                />
              </View>
            );
          }

          const isDone = timer?.status === 'done';
          return (
            <View key={id} style={styles.timerIdle}>
              {isDone ? (
                <View style={styles.doneRow}>
                  <Ionicons name="checkmark-circle" size={20} color={palette.success} />
                  <AppText variant="captionStrong">{bg.cookMode.timeUp}</AppText>
                </View>
              ) : null}
              <PrimaryButton
                title={(isDone ? bg.cookMode.restartTimer : bg.cookMode.startTimer).replace('{duration}', label)}
                variant="secondary"
                iconName={isDone ? 'refresh-outline' : 'timer-outline'}
                compact
                onPress={() => onStartTimer(id, stepIndex, duration.seconds)}
              />
            </View>
          );
        })}

        {notificationsOff && durations.length > 0 ? (
          <AppText variant="caption">{bg.cookMode.notificationsOff}</AppText>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.lg },
  timerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  clock: { flex: 1, fontVariant: ['tabular-nums'] },
  timerIdle: { gap: spacing.sm, alignItems: 'flex-start' },
  doneRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
});
