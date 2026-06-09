import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import type { RootStackParamList } from '@/app/navigation/types';
import { getBillingService } from '@/services/billing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';
import { Screen } from '@/shared/ui/Screen';
import { AppText } from '@/shared/ui/AppText';

type Props = NativeStackScreenProps<RootStackParamList, 'Paywall'>;

export function PaywallScreen(_props: Props) {
  const { palette } = useAppTheme();
  return (
    <Screen scroll>
      <View style={styles.pad}>
        <AppText variant="title">Premium</AppText>
        <AppText variant="muted">
          Higher AI caps — not unlimited. Pricing targets US willingness-to-pay for productivity + health-adjacent apps
          (see docs/PRODUCT_AND_ENGINEERING.md §13).
        </AppText>
        <View style={[styles.card, { borderColor: palette.border, backgroundColor: palette.card }]}>
          <AppText style={{ fontWeight: '700' }}>Monthly — $9.99</AppText>
          <AppText variant="muted">60 AI meal generations / month, 20 recipe unlocks, 4 planner weeks, 40 shopping assists.</AppText>
        </View>
        <View style={[styles.card, { borderColor: palette.border, backgroundColor: palette.card }]}>
          <AppText style={{ fontWeight: '700' }}>Yearly — $79.99 (~33% off)</AppText>
          <AppText variant="muted">Same monthly caps ×12 accrual cap at 720 generations / year (hard stop).</AppText>
        </View>
        <PrimaryButton title="Start checkout (stub)" onPress={() => void getBillingService().presentPaywall()} />
        <PrimaryButton title="Restore purchases (stub)" variant="ghost" onPress={() => void getBillingService().restorePurchases()} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pad: { padding: 16, gap: 12 },
  card: { padding: 14, borderRadius: 12, borderWidth: 1, gap: 6 },
});
