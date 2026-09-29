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

type Props = CompositeScreenProps<
  NativeStackScreenProps<MoreStackParamList, 'MoreMenu'>,
  BottomTabScreenProps<MainTabParamList, 'More'>
>;

const MENU_ITEMS = [
  { screen: 'Shopping' as const, title: bg.more.shopping, sub: bg.more.shoppingSub, icon: 'cart-outline' as const },
  { screen: 'Favorites' as const, title: bg.more.favorites, sub: bg.more.favoritesSub, icon: 'heart-outline' as const },
  { screen: 'Nutrition' as const, title: bg.more.nutrition, sub: bg.more.nutritionSub, icon: 'nutrition-outline' as const },
  { screen: 'SettingsDetail' as const, title: bg.more.settings, sub: bg.more.settingsSub, icon: 'settings-outline' as const },
];

export function MoreMenuScreen({ navigation }: Props) {
  const { palette } = useAppTheme();

  return (
    <Screen scroll padded edges={['top', 'left', 'right']}>
      <View style={styles.content}>
        <View style={styles.header}>
          <AppText variant="title">{bg.more.title}</AppText>
          <AppText variant="muted">Your kitchen tools and account.</AppText>
        </View>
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
                <AppText variant="muted">{item.sub}</AppText>
              </View>
              <Ionicons name="chevron-forward" size={20} color={palette.textMuted} />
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
    <Screen scroll padded edges={['top', 'left', 'right']}>
      <ScreenHeader showBack />
      <AppText variant="title" style={styles.detailTitle}>{bg.more.settings}</AppText>
      <View style={styles.content}>
        <SettingsScreen onOpenPaywall={openPaywall} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { marginTop: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxxl },
  header: { gap: spacing.xs, marginBottom: spacing.sm },
  detailTitle: { marginTop: spacing.md, marginBottom: spacing.sm },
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
