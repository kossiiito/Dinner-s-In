import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { RootStackParamList } from '@/app/navigation/types';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';
import { Screen } from '@/shared/ui/Screen';
import { AppText } from '@/shared/ui/AppText';
import { useAppTheme } from '@/shared/theme/ThemeProvider';

type Props = NativeStackScreenProps<RootStackParamList, 'OnboardingGoals'>;

const goals = ['Save money', 'Eat healthier', 'Reduce food waste', 'Learn new cuisines'] as const;

export function OnboardingGoalsScreen({ navigation }: Props) {
  const { palette } = useAppTheme();
  const [selected, setSelected] = useState<string[]>(['Save money']);

  function toggle(g: string) {
    setSelected((prev) => (prev.includes(g) ? prev.filter((x) => x !== g) : [...prev, g]));
  }

  return (
    <Screen scroll>
      <View style={styles.pad}>
        <AppText variant="title">Your goals</AppText>
        <AppText variant="muted">Pick one or more — we tune suggestions accordingly.</AppText>
        <View style={styles.chips}>
          {goals.map((g) => {
            const on = selected.includes(g);
            return (
              <Pressable
                key={g}
                onPress={() => toggle(g)}
                style={[
                  styles.chip,
                  { borderColor: palette.border, backgroundColor: on ? palette.primary : palette.card },
                ]}
              >
                <AppText style={{ color: on ? palette.primaryContrast : palette.text }}>{g}</AppText>
              </Pressable>
            );
          })}
        </View>
        <PrimaryButton title="Next" onPress={() => navigation.navigate('OnboardingDiet')} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pad: { padding: 24, gap: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginVertical: 12 },
  chip: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
  },
});
