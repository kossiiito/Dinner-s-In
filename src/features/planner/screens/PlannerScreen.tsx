import { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import type { MainTabParamList } from '@/app/navigation/types';
import { WEEK_DAYS, useWeeklyPlan } from '@/features/planner/hooks/useWeeklyPlan';
import { bg } from '@/shared/i18n/strings';
import { spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { Card } from '@/shared/ui/Card';
import { Input } from '@/shared/ui/Input';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';
import { Screen } from '@/shared/ui/Screen';
import { AppText } from '@/shared/ui/AppText';
import { Skeleton } from '@/shared/ui/Skeleton';

type Props = BottomTabScreenProps<MainTabParamList, 'Planner'>;

export function PlannerScreen(_props: Props) {
  const { palette } = useAppTheme();
  const { plan, userId, isLoading, isSaving, lastSaved, updateDay, savePlan, weekStart } = useWeeklyPlan();

  return (
    <Screen scroll>
      <View style={styles.pad}>
        <AppText variant="title">{bg.planner.title}</AppText>
        <AppText variant="muted">{bg.planner.subtitle}</AppText>
        <AppText variant="caption">Седмица от {weekStart}</AppText>

        {!userId ? <AppText style={{ color: palette.danger }}>{bg.planner.signIn}</AppText> : null}

        {isLoading ? (
          <Card>
            <Skeleton height={48} />
            <Skeleton height={48} style={{ marginTop: spacing.sm }} />
          </Card>
        ) : (
          WEEK_DAYS.map((day) => (
            <Input
              key={day}
              label={day}
              value={plan[day].title}
              onChangeText={(text) => updateDay(day, text)}
              placeholder={bg.planner.mealPlaceholder}
            />
          ))
        )}

        <PrimaryButton
          title={isSaving ? bg.planner.saving : lastSaved ? `✓ ${bg.planner.saved}` : bg.planner.save}
          icon="📅"
          loading={isSaving}
          disabled={!userId}
          onPress={() => void savePlan().catch(() => undefined)}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pad: { padding: spacing.lg, gap: spacing.md },
});
