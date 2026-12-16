import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';

import { LinearGradient } from 'expo-linear-gradient';

import { NativeStackScreenProps } from '@react-navigation/native-stack';

import React, { useCallback, useEffect, useState } from 'react';

import { Platform, Pressable, StyleSheet, View } from 'react-native';



import type { RootStackParamList } from '@/app/navigation/types';

import { useRestorePurchases } from '@/features/settings/hooks/useRestorePurchases';
import { showBillingIdentityDialog } from '@/features/settings/showBillingIdentityDialog';

import { getBillingService } from '@/services/billing';

import { BillingIdentityError } from '@/services/billing/types';

import { track } from '@/shared/analytics/analytics';
import { env } from '@/shared/api/env';
import { PLAN_LIMITS } from '@/shared/constants/planLimits';

import { getFallbackSubscriptionPrices, type SubscriptionDisplayPrices } from '@/shared/billing/displayPricing';

import { bg } from '@/shared/i18n/strings';

import { radius, spacing } from '@/shared/theme/spacing';

import { heroShadow } from '@/shared/theme/shadows';

import { typography } from '@/shared/theme/typography';

import { useAppTheme } from '@/shared/theme/ThemeProvider';

import { AppText } from '@/shared/ui/AppText';

import { Badge } from '@/shared/ui/Badge';

import { Card } from '@/shared/ui/Card';

import { ErrorBanner } from '@/shared/ui/ErrorBanner';

import { PrimaryButton } from '@/shared/ui/PrimaryButton';

import { Screen } from '@/shared/ui/Screen';

import { Skeleton } from '@/shared/ui/Skeleton';
import { openHttps } from '@/shared/utils/openHttps';



type Props = NativeStackScreenProps<RootStackParamList, 'Paywall'>;



const { free: F, premium: P } = PLAN_LIMITS;



const FEATURES = [

  { label: bg.paywall.aiDaily, free: String(F.aiDaily), premium: String(P.aiDaily) },

  { label: bg.paywall.aiMonthly, free: String(F.aiMonthly), premium: String(P.aiMonthly) },

  { label: bg.paywall.picturesMonthly, free: String(F.illustrationMonthly), premium: String(P.illustrationMonthly) },

  { label: bg.paywall.receiptWeekly, free: String(F.receiptWeekly), premium: '—' },

  { label: bg.paywall.receiptMonthly, free: String(F.receiptMonthly), premium: String(P.receiptMonthly) },

  { label: bg.paywall.familyProfiles, free: bg.paywall.familyProfilesFree, premium: bg.paywall.unlimited },
  { label: bg.paywall.profileEditing, free: bg.paywall.profileEditingFree, premium: bg.paywall.profileEditingPremium },

  {

    label: bg.paywall.familyFilteredMonthly,

    free: String(F.familyFilteredMonthly),

    premium: bg.paywall.unlimited,

  },

  {

    label: bg.paywall.dinnerShareMonthly,

    free: String(F.dinnerShareMonthly),

    premium: bg.paywall.unlimited,

  },

  { label: bg.paywall.ads, free: bg.paywall.adsFree, premium: bg.paywall.adsPremium },

];



function monthlyIntroLine(prices: SubscriptionDisplayPrices): string | null {

  const intro = prices.monthlyIntro;

  if (!intro) return null;

  if (intro.priceString == null) {

    return bg.paywall.monthlyIntroFree.replace('{price}', prices.monthly);

  }

  return bg.paywall.monthlyIntroPaid

    .replace('{intro}', intro.priceString)

    .replace('{price}', prices.monthly);

}



export function PaywallScreen(_props: Props) {

  const { palette, scheme } = useAppTheme();

  const billing = getBillingService();

  const [busy, setBusy] = useState<'monthly' | 'yearly' | null>(null);

  const [error, setError] = useState<string | null>(null);

  const [tier, setTier] = useState<string>('free');

  const [loading, setLoading] = useState(true);

  const [loadError, setLoadError] = useState<unknown>(null);

  const [prices, setPrices] = useState<SubscriptionDisplayPrices>(getFallbackSubscriptionPrices());
  const { restoring, restore } = useRestorePurchases(setTier);



  const load = useCallback(async () => {
    setLoading(true);
    try {
      // No configure() here: BillingBootstrap owns it, and calling it without a
      // user id signs RevenueCat out.
      setTier(await billing.getPlanTier());
      setPrices((await billing.getSubscriptionPrices()) ?? getFallbackSubscriptionPrices());
      setLoadError(null);
    } catch (e) {
      setLoadError(e ?? bg.common.error);
    } finally {
      setLoading(false);
    }
  }, [billing]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    track({ name: 'paywall_view', props: {} });
  }, []);



  const run = async (action: 'monthly' | 'yearly') => {

    setBusy(action);

    setError(null);

    track({ name: 'subscribe_started', props: { plan: action } });
    let purchased = false;

    try {

      await billing.purchasePackage(action);
      purchased = true;
      track({ name: 'subscribe_success', props: { plan: action } });

      setTier(await billing.getPlanTier());

    } catch (e) {

      // Includes a cancelled store sheet and an identity refusal.
      if (!purchased) track({ name: 'subscribe_failed', props: { plan: action } });

      if (e instanceof BillingIdentityError) {
        showBillingIdentityDialog(() => void run(action));
      } else {
        setError(e instanceof Error ? e.message : bg.common.error);
      }

    } finally {

      setBusy(null);

    }

  };

  const introLine = monthlyIntroLine(prices);
  const legalLinks = [
    { label: bg.paywall.terms, url: env.termsUrl },
    { label: bg.paywall.privacy, url: env.privacyUrl },
  ].filter((link) => link.url);



  return (

    <Screen scroll padded edges={['left', 'right', 'bottom']}>

      <View style={styles.content}>

        <View style={[styles.heroWrap, heroShadow(scheme)]}>

          <LinearGradient

            colors={[palette.heroGradientStart, palette.heroGradientMid, palette.heroGradientEnd]}

            locations={[0, 0.45, 1]}

            start={{ x: 0.5, y: 1 }}

            end={{ x: 0.5, y: 0 }}

            style={styles.hero}

          >

            <MaterialCommunityIcons name="crown" size={48} color={palette.onGradient} />

            <AppText style={[styles.heroTitle, { color: palette.onGradient }]}>{bg.paywall.title}</AppText>

            <AppText style={[styles.heroSub, { color: palette.onGradient }]}>

              {tier === 'premium' ? bg.paywall.subtitlePremium : `${bg.paywall.subtitle} ${bg.paywall.free}`}

            </AppText>

            {tier === 'premium' ? (

              // Inverted on purpose: the shared premium Badge is unreadable on this gradient.
              <View style={[styles.activePill, { backgroundColor: palette.onGradient }]}>
                <Ionicons name="checkmark" size={16} color={palette.heroGradientStart} />
                <AppText variant="label" style={{ color: palette.heroGradientStart }}>
                  {bg.paywall.premiumActive}
                </AppText>
              </View>

            ) : null}

          </LinearGradient>

        </View>



        {loadError ? (
          <ErrorBanner error={loadError} onRetry={() => void load()} retrying={loading} />
        ) : loading ? (
          <View testID="paywall-loading">
            <Card>
              <Skeleton height={20} />
              <Skeleton height={16} style={{ marginTop: spacing.sm }} />
            </Card>
          </View>
        ) : null}

        {error ? <AppText style={{ color: palette.danger }}>{error}</AppText> : null}



        <Card>

          <View style={styles.compareHeader}>

            <AppText variant="label" style={{ flex: 1 }}>

              {bg.paywall.feature}

            </AppText>

            <AppText variant="caption" style={styles.col}>

              {bg.paywall.free}

            </AppText>

            <AppText variant="caption" style={[styles.col, { color: palette.primary }]}>

              Premium

            </AppText>

          </View>

          {FEATURES.map((f) => (

            <View key={f.label} style={[styles.compareRow, { borderTopColor: palette.border }]}>

              <AppText variant="muted" style={{ flex: 1 }}>

                {f.label}

              </AppText>

              <AppText variant="caption" style={styles.col}>

                {f.free}

              </AppText>

              <AppText variant="caption" style={[styles.col, { fontWeight: '600', color: palette.primary }]}>

                {f.premium}

              </AppText>

            </View>

          ))}

        </Card>



        <Card style={tier === 'premium' ? { opacity: 0.7 } : undefined}>

          <Badge label={bg.paywall.popular} variant="warning" />

          <AppText variant="subtitle" style={{ marginTop: spacing.sm }}>
            {bg.paywall.yearlyPrefix} — {prices.yearly}
            {prices.yearlySavingsLabel ? ` (${prices.yearlySavingsLabel})` : ''}
          </AppText>

          <AppText variant="muted">{bg.paywall.yearlyDesc}</AppText>

          <PrimaryButton

            title={busy === 'yearly' ? bg.paywall.processing : bg.paywall.subscribeYearly}

            variant="primary"

            onPress={() => void run('yearly')}

            loading={busy === 'yearly'}

            disabled={tier === 'premium' || restoring}

            style={{ marginTop: spacing.md }}

          />

        </Card>



        <Card style={tier === 'premium' ? { opacity: 0.7 } : undefined}>

          <AppText variant="subtitle">

            {bg.paywall.monthlyPrefix} — {prices.monthly}

          </AppText>

          {introLine ? <AppText variant="muted">{introLine}</AppText> : null}

          <AppText variant="muted">{bg.paywall.monthlyDesc}</AppText>

          <PrimaryButton

            title={busy === 'monthly' ? bg.paywall.processing : bg.paywall.subscribeMonthly}

            variant="secondary"

            onPress={() => void run('monthly')}

            loading={busy === 'monthly'}

            disabled={tier === 'premium' || restoring}

            style={{ marginTop: spacing.md }}

          />

        </Card>

        <AppText testID="paywall-disclosure" variant="caption" style={styles.disclosure}>
          {Platform.OS === 'ios' ? bg.paywall.disclosureIos : bg.paywall.disclosureAndroid}
        </AppText>

        <PrimaryButton
          title={restoring ? bg.paywall.restoring : bg.paywall.restore}
          variant="ghost"
          onPress={() => void restore()}
          disabled={restoring || busy !== null}
        />

        <View style={styles.legalRow}>
          {legalLinks.map((link) => (
            <Pressable
              key={link.label}
              accessibilityRole="link"
              onPress={() => openHttps(link.url)}
              style={styles.legalLink}
            >
              <AppText variant="label">{link.label}</AppText>
            </Pressable>
          ))}
        </View>

      </View>

    </Screen>

  );

}



const styles = StyleSheet.create({

  content: { gap: spacing.md, paddingBottom: spacing.xxxl },

  heroWrap: { borderRadius: radius.xxl, overflow: 'hidden' },

  hero: { padding: spacing.xl, alignItems: 'center', gap: spacing.sm },

  heroTitle: { ...typography.hero },

  heroSub: { ...typography.caption, opacity: 0.9, textAlign: 'center' },

  activePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
  },

  compareHeader: { flexDirection: 'row', marginBottom: spacing.sm },

  compareRow: {

    flexDirection: 'row',

    paddingVertical: spacing.sm,

    borderTopWidth: StyleSheet.hairlineWidth,

  },

  col: { width: 72, textAlign: 'center' },

  disclosure: { textAlign: 'center' },
  legalRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: spacing.md },
  legalLink: { minHeight: 44, minWidth: 44, justifyContent: 'center', paddingHorizontal: spacing.sm },

});
