import { Ionicons } from '@expo/vector-icons';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import type { RootStackParamList } from '@/app/navigation/types';
import { OnboardingFrame } from '@/features/onboarding/components/OnboardingFrame';
import { OnboardingHero } from '@/features/onboarding/components/OnboardingHero';
import { completionRows, completionTitle } from '@/features/onboarding/completionSummary';
import { bg } from '@/shared/i18n/strings';
import { useOnboardingStore } from '@/shared/storage/onboardingStore';
import { spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';
import { Card } from '@/shared/ui/Card';

type Props = NativeStackScreenProps<RootStackParamList, 'OnboardingDone'>;

export function OnboardingDoneScreen({ navigation }: Props) {
  const { palette } = useAppTheme();
  const setCompleted = useOnboardingStore((s) => s.setCompleted);
  const displayName = useOnboardingStore((s) => s.displayName);
  const goals = useOnboardingStore((s) => s.goals);
  const dietTags = useOnboardingStore((s) => s.dietTags);
  const allergens = useOnboardingStore((s) => s.allergens);
  const mealPreferences = useOnboardingStore((s) => s.mealPreferences);
  const title = completionTitle(displayName);
  const rows = completionRows({
    goals,
    dietTags,
    allergens,
    cuisines: mealPreferences.cuisine ?? [],
  });

  return (
    <OnboardingFrame
      step={5}
      onBack={() => navigation.goBack()}
      ctaTitle={bg.onboarding.enter}
      onContinue={() => setCompleted(true)}
      footerNote={bg.onboarding.doneSub}
      centerContent
    >
      <OnboardingHero size={160} />
      <AppText variant="title" style={[styles.center, { color: palette.brassText }]}>
        {title}
      </AppText>
      <Card>
        <View style={styles.list}>
          {rows.map((row) => (
            <View key={row.key} style={styles.row}>
              {row.checked ? (
                <Ionicons name="checkmark-circle" size={18} color={palette.primary} />
              ) : null}
              <View style={styles.rowText}>
                <AppText variant="caption">{row.label}</AppText>
                <AppText variant="body">{row.value}</AppText>
              </View>
            </View>
          ))}
        </View>
      </Card>
    </OnboardingFrame>
  );
}

const styles = StyleSheet.create({
  center: { textAlign: 'center' },
  list: { gap: spacing.md },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  rowText: { flex: 1, gap: spacing.xs },
});
