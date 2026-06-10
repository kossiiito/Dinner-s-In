import { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { MainTabParamList } from '@/app/navigation/types';
import { usePantryStore } from '@/features/pantry/state/pantryStore';
import { getBillingService } from '@/services/billing';
import { AdBanner } from '@/shared/ads/AdBanner';
import { trackEvent } from '@/shared/analytics/track';
import { bg } from '@/shared/i18n/strings';
import { spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { Badge } from '@/shared/ui/Badge';
import { Card } from '@/shared/ui/Card';
import { Chip } from '@/shared/ui/Chip';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';
import { Screen } from '@/shared/ui/Screen';
import { AppText } from '@/shared/ui/AppText';

type Props = BottomTabScreenProps<MainTabParamList, 'Home'>;

const QUICK_ITEMS = ['Яйца', 'Домати', 'Лук', 'Сирене', 'Пиле', 'Ориз'];

export function HomeScreen({ navigation }: Props) {
  const { palette } = useAppTheme();
  const items = usePantryStore((s) => s.items);
  const addItem = usePantryStore((s) => s.addItem);
  const [planTier, setPlanTier] = useState('free');

  useEffect(() => {
    void getBillingService()
      .getPlanTier()
      .then(setPlanTier);
  }, []);

  return (
    <Screen scroll>
      <View style={[styles.hero, { backgroundColor: palette.primaryMuted }]}>
        <Badge label={planTier === 'premium' ? '⭐ Premium' : '🍳 Free'} variant={planTier === 'premium' ? 'premium' : 'default'} />
        <AppText variant="title" style={styles.heroTitle}>{bg.home.hero}</AppText>
        <AppText variant="muted">{bg.home.heroSub}</AppText>
        <PrimaryButton
          title={bg.home.ctaSuggestions}
          icon="✨"
          onPress={() => {
            trackEvent('home_cta_suggestions');
            navigation.navigate('Suggestions');
          }}
          style={styles.heroBtn}
        />
      </View>

      <View style={styles.pad}>
        <Card elevated>
          <View style={styles.statsRow}>
            <AppText style={{ fontSize: 32 }}>🥫</AppText>
            <View style={{ flex: 1 }}>
              <AppText variant="subtitle">{bg.home.pantryStats}</AppText>
              <AppText variant="muted">
                {items.length} {bg.home.items}
                {items.length === 0 ? ` — ${bg.home.emptyPantry}` : ''}
              </AppText>
            </View>
            <PrimaryButton
              title="+"
              onPress={() => navigation.navigate('Pantry')}
              style={styles.miniBtn}
            />
          </View>
        </Card>

        <AppText variant="label" style={styles.section}>{bg.home.quickAdd}</AppText>
        <View style={styles.chips}>
          {QUICK_ITEMS.map((name) => (
            <Chip
              key={name}
              label={name}
              onPress={() => {
                if (!items.some((i) => i.name.toLowerCase() === name.toLowerCase())) {
                  addItem({ name });
                  trackEvent('home_quick_add', { name });
                }
                navigation.navigate('Pantry');
              }}
            />
          ))}
        </View>

        <PrimaryButton
          title={bg.home.ctaPremium}
          variant="accent"
          icon="👑"
          onPress={() => {
            trackEvent('home_open_paywall');
            navigation.getParent()?.navigate('Paywall');
          }}
        />
        <AdBanner />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: {
    padding: spacing.xl,
    paddingTop: spacing.xxl,
    gap: spacing.sm,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
  },
  heroTitle: { marginTop: spacing.sm },
  heroBtn: { marginTop: spacing.md },
  pad: { padding: spacing.lg, gap: spacing.md },
  statsRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  miniBtn: { paddingHorizontal: spacing.md, minWidth: 48 },
  section: { marginTop: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
