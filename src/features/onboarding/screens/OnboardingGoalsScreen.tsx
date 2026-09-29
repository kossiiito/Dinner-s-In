import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import type { RootStackParamList } from '@/app/navigation/types';
import { bg } from '@/shared/i18n/strings';
import { useOnboardingStore } from '@/shared/storage/onboardingStore';
import { spacing } from '@/shared/theme/spacing';
import { AppText } from '@/shared/ui/AppText';
import { Chip } from '@/shared/ui/Chip';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';
import { ProgressBar } from '@/shared/ui/ProgressBar';
import { Screen } from '@/shared/ui/Screen';

type Props = NativeStackScreenProps<RootStackParamList, 'OnboardingGoals'>;

const goals = [
  { id: 'save_money', label: 'Save money', icon: '💰' },
  { id: 'eat_healthier', label: 'Eat healthier', icon: '🥗' },
  { id: 'reduce_waste', label: 'Reduce waste', icon: '♻️' },
  { id: 'new_cuisines', label: 'Try new cuisines', icon: '🌍' },
] as const;

export function OnboardingGoalsScreen({ navigation }: Props) {
  const selected = useOnboardingStore((s) => s.goals);
  const setGoals = useOnboardingStore((s) => s.setGoals);

  function toggle(id: string) {
    setGoals(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  }

  return (
    <Screen scroll padded edges={['top', 'left', 'right', 'bottom']}>
      <View style={styles.pad}>
        <ProgressBar step={2} total={4} />
        <AppText variant="caption">{bg.onboarding.step} 2/4</AppText>
        <AppText variant="title">{bg.onboarding.goalsTitle}</AppText>
        <AppText variant="muted">{bg.onboarding.goalsSub}</AppText>
        <View style={styles.chips}>
          {goals.map((g) => (
            <Chip
              key={g.id}
              label={g.label}
              icon={g.icon}
              selected={selected.includes(g.id)}
              onPress={() => toggle(g.id)}
            />
          ))}
        </View>
        <PrimaryButton title={bg.onboarding.next} variant="brass" onPress={() => navigation.navigate('OnboardingDiet')} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pad: { paddingVertical: spacing.xl, gap: spacing.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginVertical: spacing.md },
});
