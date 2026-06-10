import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { RootStackParamList } from '@/app/navigation/types';
import { getBillingService } from '@/services/billing';
import { bg } from '@/shared/i18n/strings';
import { spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { Badge } from '@/shared/ui/Badge';
import { Card } from '@/shared/ui/Card';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';
import { Screen } from '@/shared/ui/Screen';
import { AppText } from '@/shared/ui/AppText';
import { Skeleton } from '@/shared/ui/Skeleton';

type Props = NativeStackScreenProps<RootStackParamList, 'Paywall'>;

const FEATURES = [
  { label: bg.paywall.aiDaily, free: '3', premium: '20' },
  { label: bg.paywall.aiMonthly, free: '15', premium: '60' },
  { label: bg.paywall.ads, free: '✓', premium: '✕' },
  { label: bg.paywall.planner, free: '1 седм.', premium: '4 седм.' },
];

export function PaywallScreen(_props: Props) {
  const { palette } = useAppTheme();
  const billing = getBillingService();
  const [busy, setBusy] = useState<'monthly' | 'yearly' | 'restore' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tier, setTier] = useState<string>('free');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void (async () => {
      await billing.configure();
      setTier(await billing.getPlanTier());
      setLoading(false);
    })();
  }, [billing]);

  const run = async (action: 'monthly' | 'yearly' | 'restore') => {
    setBusy(action);
    setError(null);
    try {
      if (action === 'restore') await billing.restorePurchases();
      else await billing.purchasePackage(action);
      setTier(await billing.getPlanTier());
    } catch (e) {
      setError(e instanceof Error ? e.message : bg.common.error);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen scroll>
      <View style={styles.pad}>
        <View style={[styles.hero, { backgroundColor: palette.primaryMuted }]}>
          <AppText style={{ fontSize: 48 }}>👑</AppText>
          <AppText variant="title">{bg.paywall.title}</AppText>
          <AppText variant="muted">
            {bg.paywall.subtitle} {tier === 'premium' ? bg.paywall.premium : bg.paywall.free}
          </AppText>
          {tier === 'premium' ? <Badge label="⭐ Premium активен" variant="premium" /> : null}
        </View>

        <AppText variant="caption" style={{ textAlign: 'center' }}>{bg.paywall.socialProof}</AppText>

        {loading ? (
          <Card>
            <Skeleton height={20} />
            <Skeleton height={16} style={{ marginTop: spacing.sm }} />
          </Card>
        ) : null}
        {error ? <AppText style={{ color: palette.danger }}>{error}</AppText> : null}

        <Card elevated>
          <View style={styles.compareHeader}>
            <AppText variant="label" style={{ flex: 1 }}>{bg.paywall.feature}</AppText>
            <AppText variant="caption" style={styles.col}>{bg.paywall.free}</AppText>
            <AppText variant="caption" style={[styles.col, { color: palette.primary }]}>Premium</AppText>
          </View>
          {FEATURES.map((f) => (
            <View key={f.label} style={styles.compareRow}>
              <AppText variant="muted" style={{ flex: 1 }}>{f.label}</AppText>
              <AppText variant="caption" style={styles.col}>{f.free}</AppText>
              <AppText variant="caption" style={[styles.col, { fontWeight: '600' }]}>{f.premium}</AppText>
            </View>
          ))}
        </Card>

        <Card elevated style={tier === 'premium' ? { opacity: 0.7 } : undefined}>
          <Badge label="Популярен" variant="warning" />
          <AppText variant="subtitle" style={{ marginTop: spacing.sm }}>{bg.paywall.monthly}</AppText>
          <AppText variant="muted">{bg.paywall.monthlyDesc}</AppText>
          <PrimaryButton
            title={busy === 'monthly' ? bg.paywall.processing : bg.paywall.subscribeMonthly}
            onPress={() => void run('monthly')}
            loading={busy === 'monthly'}
            disabled={tier === 'premium'}
            style={{ marginTop: spacing.md }}
          />
        </Card>

        <Card style={tier === 'premium' ? { opacity: 0.7 } : undefined}>
          <AppText variant="subtitle">{bg.paywall.yearly}</AppText>
          <AppText variant="muted">{bg.paywall.yearlyDesc}</AppText>
          <PrimaryButton
            title={busy === 'yearly' ? bg.paywall.processing : bg.paywall.subscribeYearly}
            variant="accent"
            onPress={() => void run('yearly')}
            loading={busy === 'yearly'}
            disabled={tier === 'premium'}
            style={{ marginTop: spacing.md }}
          />
        </Card>

        <PrimaryButton
          title={busy === 'restore' ? bg.paywall.restoring : bg.paywall.restore}
          variant="ghost"
          onPress={() => void run('restore')}
          loading={busy === 'restore'}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pad: { padding: spacing.lg, gap: spacing.md },
  hero: { padding: spacing.xl, borderRadius: 16, alignItems: 'center', gap: spacing.sm },
  compareHeader: { flexDirection: 'row', marginBottom: spacing.sm },
  compareRow: { flexDirection: 'row', paddingVertical: spacing.xs, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#ccc' },
  col: { width: 64, textAlign: 'center' },
});
