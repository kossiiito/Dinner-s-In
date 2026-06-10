import React, { useEffect, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { useAuthSession } from '@/features/auth/hooks/useAuthSession';
import { usePreferencesSync } from '@/features/preferences/hooks/usePreferencesSync';
import { getBillingService } from '@/services/billing';
import { env } from '@/shared/api/env';
import { bg } from '@/shared/i18n/strings';
import { useOnboardingStore } from '@/shared/storage/onboardingStore';
import { useSettingsStore, ThemePreference } from '@/shared/storage/settingsStore';
import { spacing } from '@/shared/theme/spacing';
import { Badge } from '@/shared/ui/Badge';
import { Card } from '@/shared/ui/Card';
import { Chip } from '@/shared/ui/Chip';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';
import { AppText } from '@/shared/ui/AppText';

function open(url: string) {
  void Linking.openURL(url);
}

const themeLabels: Record<ThemePreference, string> = {
  system: 'Системна',
  light: 'Светла',
  dark: 'Тъмна',
};

type Props = {
  onOpenPaywall?: () => void;
};

export function SettingsScreen({ onOpenPaywall }: Props) {
  const theme = useSettingsStore((s) => s.theme);
  const setTheme = useSettingsStore((s) => s.setTheme);
  const { user, signOut } = useAuthSession();
  const goals = useOnboardingStore((s) => s.goals);
  const dietTags = useOnboardingStore((s) => s.dietTags);
  const allergens = useOnboardingStore((s) => s.allergens);
  const { syncNow, isSyncing, prefsSynced } = usePreferencesSync();
  const [planTier, setPlanTier] = useState('free');
  const [restoring, setRestoring] = useState(false);

  useEffect(() => {
    void getBillingService()
      .getPlanTier()
      .then(setPlanTier);
  }, []);

  const modes: ThemePreference[] = ['system', 'light', 'dark'];

  const openPaywall = () => {
    onOpenPaywall?.();
  };

  return (
    <View style={styles.wrap}>
      <AppText variant="muted">
        {user?.email ? `${bg.settings.signedIn} ${user.email}` : bg.settings.signedIn}
      </AppText>
      <Badge
        label={`${bg.settings.plan}: ${planTier === 'premium' ? 'Premium ⭐' : 'Free'}`}
        variant={planTier === 'premium' ? 'premium' : 'default'}
      />

      <Card style={styles.section}>
        <AppText variant="subtitle">{bg.settings.preferences}</AppText>
        <AppText variant="muted">{bg.settings.goals}: {goals.join(', ') || '—'}</AppText>
        <AppText variant="muted">Диета: {dietTags.join(', ') || '—'}</AppText>
        <AppText variant="muted">{bg.settings.allergens}: {allergens.join(', ') || '—'}</AppText>
        {user ? (
          <PrimaryButton
            title={isSyncing ? bg.common.loading : prefsSynced ? '✓ Синхронизирано' : bg.settings.syncPrefs}
            variant="ghost"
            disabled={isSyncing || prefsSynced}
            onPress={() => void syncNow().catch(() => undefined)}
            style={{ marginTop: spacing.sm }}
          />
        ) : null}
      </Card>

      <AppText variant="label" style={styles.sectionTitle}>{bg.settings.appearance}</AppText>
      <View style={styles.row}>
        {modes.map((m) => (
          <Chip key={m} label={themeLabels[m]} selected={theme === m} onPress={() => setTheme(m)} />
        ))}
      </View>

      <PrimaryButton title={bg.settings.manageSub} icon="👑" onPress={openPaywall} />
      <PrimaryButton
        title={restoring ? bg.paywall.restoring : bg.settings.restore}
        variant="ghost"
        onPress={() => {
          setRestoring(true);
          void getBillingService()
            .restorePurchases()
            .then(() => getBillingService().getPlanTier())
            .then(setPlanTier)
            .finally(() => setRestoring(false));
        }}
      />

      {user ? <PrimaryButton title={bg.settings.signOut} variant="ghost" onPress={() => void signOut()} /> : null}

      <AppText variant="label" style={styles.sectionTitle}>{bg.settings.legal}</AppText>
      <PrimaryButton title={bg.settings.privacy} variant="ghost" onPress={() => open(env.privacyUrl)} />
      <PrimaryButton title={bg.settings.terms} variant="ghost" onPress={() => open(env.termsUrl)} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.md },
  section: { marginTop: spacing.sm },
  sectionTitle: { marginTop: spacing.md },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
