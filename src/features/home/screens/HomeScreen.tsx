import { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import type { MainTabParamList } from '@/app/navigation/types';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';
import { Screen } from '@/shared/ui/Screen';
import { AppText } from '@/shared/ui/AppText';
import { trackEvent } from '@/shared/analytics/track';

type Props = BottomTabScreenProps<MainTabParamList, 'Home'>;

export function HomeScreen({ navigation }: Props) {
  return (
    <Screen scroll>
      <View style={styles.pad}>
        <AppText variant="title">What can I cook today?</AppText>
        <AppText variant="muted" style={styles.sub}>
          Turn pantry staples into fast meals. Premium unlocks higher AI caps — never “unlimited” to protect margins.
        </AppText>
        <PrimaryButton
          title="Get suggestions"
          onPress={() => {
            trackEvent('home_cta_suggestions');
            navigation.navigate('Suggestions');
          }}
          style={styles.btn}
        />
        <PrimaryButton
          title="See Premium plans"
          variant="ghost"
          onPress={() => {
            trackEvent('home_open_paywall');
            navigation.getParent()?.navigate('Paywall');
          }}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pad: { padding: 20, gap: 12 },
  sub: { marginTop: 4 },
  btn: { marginTop: 12 },
});
