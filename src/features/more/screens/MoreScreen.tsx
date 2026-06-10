import { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import { CompositeScreenProps } from '@react-navigation/native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import type { MainTabParamList, MoreStackParamList } from '@/app/navigation/types';
import { SettingsScreen } from '@/features/settings/screens/SettingsScreen';
import { bg } from '@/shared/i18n/strings';
import { spacing } from '@/shared/theme/spacing';
import { Card } from '@/shared/ui/Card';
import { Screen } from '@/shared/ui/Screen';
import { AppText } from '@/shared/ui/AppText';

type Props = CompositeScreenProps<
  NativeStackScreenProps<MoreStackParamList, 'MoreMenu'>,
  BottomTabScreenProps<MainTabParamList, 'More'>
>;

const MENU_ITEMS = [
  { screen: 'Shopping' as const, title: bg.more.shopping, sub: bg.more.shoppingSub, icon: '🛒' },
  { screen: 'Favorites' as const, title: bg.more.favorites, sub: bg.more.favoritesSub, icon: '❤️' },
  { screen: 'SettingsDetail' as const, title: bg.more.settings, sub: bg.more.settingsSub, icon: '⚙️' },
];

export function MoreMenuScreen({ navigation }: Props) {
  return (
    <Screen scroll>
      <View style={styles.pad}>
        <AppText variant="title">{bg.more.title}</AppText>
        {MENU_ITEMS.map((item) => (
          <Card key={item.screen} onPress={() => navigation.navigate(item.screen)} elevated>
            <View style={styles.row}>
              <AppText style={{ fontSize: 32 }}>{item.icon}</AppText>
              <View style={{ flex: 1 }}>
                <AppText variant="subtitle">{item.title}</AppText>
                <AppText variant="muted">{item.sub}</AppText>
              </View>
              <AppText variant="muted">›</AppText>
            </View>
          </Card>
        ))}
      </View>
    </Screen>
  );
}

export function SettingsDetailScreen({ navigation }: NativeStackScreenProps<MoreStackParamList, 'SettingsDetail'>) {
  const openPaywall = () => {
    navigation.getParent()?.getParent()?.navigate('Paywall' as never);
  };

  return (
    <Screen scroll>
      <View style={styles.pad}>
        <SettingsScreen onOpenPaywall={openPaywall} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pad: { padding: spacing.lg, gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
});
