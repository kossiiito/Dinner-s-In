import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import type { RootStackParamList } from '@/app/navigation/types';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';
import { Screen } from '@/shared/ui/Screen';
import { AppText } from '@/shared/ui/AppText';

type Props = NativeStackScreenProps<RootStackParamList, 'OnboardingWelcome'>;

export function OnboardingWelcomeScreen({ navigation }: Props) {
  return (
    <Screen scroll>
      <View style={styles.pad}>
        <AppText variant="title">Cook smarter, not harder</AppText>
        <AppText variant="muted">Personalized ideas from what you already have — with clear nutrition disclaimers.</AppText>
        <PrimaryButton title="Continue" onPress={() => navigation.navigate('OnboardingGoals')} style={styles.btn} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pad: { padding: 24, gap: 12, flex: 1, justifyContent: 'center' },
  btn: { marginTop: 16 },
});
