import { Ionicons } from '@expo/vector-icons';
import { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import { CompositeScreenProps } from '@react-navigation/native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import type { MainTabParamList, MoreStackParamList } from '@/app/navigation/types';
import { SettingsScreen } from '@/features/settings/screens/SettingsScreen';
import { bg } from '@/shared/i18n/strings';
import { spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';
import { Card } from '@/shared/ui/Card';
import { Screen } from '@/shared/ui/Screen';
import { ScreenHeader } from '@/shared/ui/ScreenHeader';

import appConfig from '../../../../app.json';

type Props = CompositeScreenProps<
  NativeStackScreenProps<MoreStackParamList, 'MoreMenu'>,
  BottomTabScreenProps<MainTabParamList, 'More'>
>;

const MENU_ITEMS = [
  { screen: 'Shopping' as const, title: bg.more.shopping, icon: 'cart-outline' as const },
  { screen: 'Favorites' as const, title: bg.more.favorites, icon: 'heart-outline' as const },
  { screen: 'Nutrition' as const, title: bg.more.nutrition, icon: 'nutrition-outline' as const },
  { screen: 'SettingsDetail' as const, title: bg.more.settings, icon: 'settings-outline' as const },
];

export function MoreMenuScreen({ navigation }: Props) {
  const { palette } = useAppTheme();

  return (
    <Screen scroll padded edges={['top', 'left', 'right']}>
      <ScreenHeader title={bg.more.title} />
      <View style={styles.menu}>
        {MENU_ITEMS.map((item) => (
          <Card
            key={item.screen}
            onPress={() => navigation.navigate(item.screen)}
            style={styles.menuCard}
          >
            <View style={styles.row}>
              <View style={[styles.iconWrap, { backgroundColor: palette.primaryMuted }]}>
                <Ionicons name={item.icon} size={24} color={palette.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <AppText variant="subtitle">{item.title}</AppText>
              </View>
              <Ionicons name="chevron-forward" size={20} color={palette.textMuted} />
            </View>
          </Card>
        ))}
      </View>
      <AppText variant="caption" style={styles.footer}>
        {bg.more.version
          .replace('{name}', appConfig.expo.name)
          .replace('{version}', appConfig.expo.version)}
      </AppText>
    </Screen>
  );
}

export function SettingsDetailScreen({ navigation }: NativeStackScreenProps<MoreStackParamList, 'SettingsDetail'>) {
  const openPaywall = () => {
    navigation.getParent()?.getParent()?.navigate('Paywall' as never);
  };

  return (
    <Screen scroll keyboard padded edges={['top', 'left', 'right']}>
      <ScreenHeader title={bg.more.settings} showBack />
      <View style={styles.content}>
        <SettingsScreen onOpenPaywall={openPaywall} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  menu: { gap: spacing.md, paddingBottom: spacing.xxxl },
  footer: { marginTop: 'auto', textAlign: 'center' },
  content: { marginTop: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxxl },
  menuCard: { paddingVertical: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  iconWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
