import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import type { RootStackParamList } from '@/app/navigation/types';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';
import { Screen } from '@/shared/ui/Screen';
import { AppText } from '@/shared/ui/AppText';
import { useAppTheme } from '@/shared/theme/ThemeProvider';

type Props = NativeStackScreenProps<RootStackParamList, 'OnboardingDiet'>;

export function OnboardingDietScreen({ navigation }: Props) {
  const { palette } = useAppTheme();
  const [allergens, setAllergens] = useState('');

  return (
    <Screen scroll>
      <View style={styles.pad}>
        <AppText variant="title">Diet & allergens</AppText>
        <AppText variant="muted">We avoid obvious conflicts; you remain responsible for medical allergies.</AppText>
        <AppText style={styles.label}>Allergens / avoid list</AppText>
        <TextInput
          value={allergens}
          onChangeText={setAllergens}
          placeholder="e.g. peanuts, shellfish"
          placeholderTextColor={palette.textMuted}
          style={[styles.input, { color: palette.text, borderColor: palette.border, backgroundColor: palette.card }]}
        />
        <PrimaryButton title="Review" onPress={() => navigation.navigate('OnboardingDone')} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pad: { padding: 24, gap: 10 },
  label: { marginTop: 8, fontWeight: '600' },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    minHeight: 48,
  },
});
