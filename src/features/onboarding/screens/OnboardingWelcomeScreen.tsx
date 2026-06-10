import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import type { RootStackParamList } from '@/app/navigation/types';
import { bg } from '@/shared/i18n/strings';
import { spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';
import { ProgressBar } from '@/shared/ui/ProgressBar';
import { Screen } from '@/shared/ui/Screen';
import { AppText } from '@/shared/ui/AppText';

type Props = NativeStackScreenProps<RootStackParamList, 'OnboardingWelcome'>;

export function OnboardingWelcomeScreen({ navigation }: Props) {
  const { palette } = useAppTheme();

  return (
    <Screen scroll>
      <View style={styles.pad}>
        <ProgressBar step={1} total={4} />
        <AppText variant="caption">{bg.onboarding.step} 1/4</AppText>
        <View style={[styles.heroIcon, { backgroundColor: palette.primaryMuted }]}>
          <AppText style={{ fontSize: 64 }}>🍳</AppText>
        </View>
        <AppText variant="title">{bg.onboarding.welcomeTitle}</AppText>
        <AppText variant="muted">{bg.onboarding.welcomeSub}</AppText>
        <PrimaryButton
          title={bg.onboarding.continue}
          onPress={() => navigation.navigate('OnboardingGoals')}
          style={styles.btn}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pad: { padding: spacing.xl, gap: spacing.md, flex: 1, justifyContent: 'center' },
  heroIcon: {
    width: 120,
    height: 120,
    borderRadius: 60,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginVertical: spacing.lg,
  },
  btn: { marginTop: spacing.lg },
});
