import React, { useEffect, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';

import { MIN_PASSWORD_LENGTH, useAuthActions } from '@/features/auth/hooks/useAuthActions';
import { useAuthSession } from '@/features/auth/hooks/useAuthSession';
import { PremiumCtaCard } from '@/features/home/components/PremiumCtaCard';
import { MealPreferencesSelector } from '@/features/preferences/components/MealPreferencesSelector';
import { usePreferencesSync } from '@/features/preferences/hooks/usePreferencesSync';
import type { MealPreferences } from '@/features/preferences/mealPreferences';
import { DeleteAccountModal } from '@/features/settings/components/DeleteAccountModal';
import { useDeleteAccount } from '@/features/settings/hooks/useDeleteAccount';
import { getBillingService } from '@/services/billing';
import {
  isAdsPrivacyOptionsRequired,
  openAdsPrivacyOptionsForm,
  resetAdsConsentForTesting,
} from '@/shared/ads/adsConsent';
import { env } from '@/shared/api/env';
import { bg } from '@/shared/i18n/strings';
import { useOnboardingStore } from '@/shared/storage/onboardingStore';
import { spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';
import { Badge } from '@/shared/ui/Badge';
import { Card } from '@/shared/ui/Card';
import { Input } from '@/shared/ui/Input';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';
import { ThemeToggle } from '@/shared/ui/ThemeToggle';

function open(url: string) {
  void Linking.openURL(url);
}

function SectionLabel({ children }: { children: string }) {
  const { palette } = useAppTheme();
  return (
    <AppText
      variant="label"
      style={{ color: palette.textMuted, textTransform: 'uppercase', letterSpacing: 0.6 }}
    >
      {children}
    </AppText>
  );
}

type Props = {
  onOpenPaywall?: () => void;
};

export function SettingsScreen({ onOpenPaywall }: Props) {
  const { palette } = useAppTheme();
  const { user, signOut } = useAuthSession();
  const allergens = useOnboardingStore((s) => s.allergens);
  const mealPreferences = useOnboardingStore((s) => s.mealPreferences);
  const setAllergens = useOnboardingStore((s) => s.setAllergens);
  const setMealPreferences = useOnboardingStore((s) => s.setMealPreferences);
  const { syncNow, isSyncing, error: preferencesError } = usePreferencesSync();
  const [allergenText, setAllergenText] = useState('');
  const [draftMealPreferences, setDraftMealPreferences] = useState<MealPreferences>(mealPreferences);
  const [preferencesMessage, setPreferencesMessage] = useState<string | null>(null);
  const { updatePassword } = useAuthActions();
  const [planTier, setPlanTier] = useState('free');
  const [restoring, setRestoring] = useState(false);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );

  const [promoCode, setPromoCode] = useState('');
  const [promoBusy, setPromoBusy] = useState(false);
  const [promoMessage, setPromoMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const { deleteAccount, isDeleting, error: deleteError, clearError } = useDeleteAccount();

  const [adPrivacyAvailable, setAdPrivacyAvailable] = useState(false);
  const [adPrivacyMessage, setAdPrivacyMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );

  useEffect(() => {
    setAllergenText(allergens.join(', '));
    setDraftMealPreferences(mealPreferences);
  }, [allergens, mealPreferences]);

  useEffect(() => {
    const billing = getBillingService();
    const refresh = () => void billing.getPlanTier().then(setPlanTier);
    refresh();
    return billing.subscribeToTierChanges(refresh);
  }, []);

  useFocusEffect(
    React.useCallback(() => {
      void getBillingService()
        .getPlanTier()
        .then(setPlanTier);
    }, []),
  );

  // Premium users never see ads, so no consent (and no privacy options row) applies to them.
  useEffect(() => {
    if (planTier === 'premium') {
      setAdPrivacyAvailable(false);
      return;
    }
    void isAdsPrivacyOptionsRequired().then(setAdPrivacyAvailable);
  }, [planTier]);

  const handleAdPrivacy = () => {
    setAdPrivacyMessage(null);
    void openAdsPrivacyOptionsForm().then((shown) => {
      if (!shown) {
        setAdPrivacyMessage({ type: 'error', text: bg.settings.adPrivacyError });
      }
    });
  };

  const handleResetAdConsent = () => {
    void resetAdsConsentForTesting().then((done) => {
      setAdPrivacyMessage(
        done
          ? { type: 'success', text: bg.settings.adPrivacyResetDevDone }
          : { type: 'error', text: bg.settings.adPrivacyError },
      );
    });
  };

  const openPaywall = () => {
    onOpenPaywall?.();
  };

  const savePreferences = () => {
    setPreferencesMessage(null);
    setAllergens(allergenText.split(',').map((item) => item.trim()).filter(Boolean));
    setMealPreferences(draftMealPreferences);
    void syncNow()
      .then(() => setPreferencesMessage('Preferences saved.'))
      .catch(() => undefined);
  };

  const handleRestore = () => {
    setRestoring(true);
    void getBillingService()
      .restorePurchases()
      .then(() => getBillingService().getPlanTier())
      .then(setPlanTier)
      .finally(() => setRestoring(false));
  };

  const handleRedeemPromo = () => {
    const code = promoCode.trim();
    if (!code) {
      setPromoMessage({ type: 'error', text: bg.settings.promoCodeEmpty });
      return;
    }
    setPromoBusy(true);
    setPromoMessage(null);
    void getBillingService()
      .redeemPromoCode(code)
      .then(() => setPromoMessage({ type: 'success', text: bg.settings.promoCodeSuccess }))
      .catch((e: unknown) =>
        setPromoMessage({ type: 'error', text: e instanceof Error ? e.message : bg.common.error }),
      )
      .finally(() => setPromoBusy(false));
  };

  const handleSetPassword = () => {
    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      setPasswordMessage({ type: 'error', text: bg.auth.passwordMin });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordMessage({ type: 'error', text: bg.auth.passwordMismatch });
      return;
    }
    setPasswordBusy(true);
    setPasswordMessage(null);
    void updatePassword(newPassword)
      .then(() => {
        setNewPassword('');
        setConfirmPassword('');
        setPasswordMessage({ type: 'success', text: bg.settings.setPasswordSuccess });
      })
      .catch((e: unknown) =>
        setPasswordMessage({ type: 'error', text: e instanceof Error ? e.message : bg.common.error }),
      )
      .finally(() => setPasswordBusy(false));
  };

  const openDeleteModal = () => {
    clearError();
    setDeleteModalOpen(true);
  };

  // On success the hook signs the user out, which sends the navigator back to
  // the auth screen; on failure the modal stays open with the error shown.
  const handleConfirmDelete = () => {
    void deleteAccount().then((ok) => {
      if (ok) setDeleteModalOpen(false);
    });
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.section}>
        <SectionLabel>{bg.settings.sectionAccount}</SectionLabel>
        <Card>
          <AppText variant="muted">
            {user?.email ? `${bg.settings.signedIn} ${user.email}` : bg.settings.guestAccount}
          </AppText>
          {user?.email ? (
            <View style={styles.passwordBlock}>
              <AppText variant="subtitle">{bg.settings.setPasswordTitle}</AppText>
              <Input
                label={bg.auth.password}
                value={newPassword}
                onChangeText={(v) => {
                  setNewPassword(v);
                  setPasswordMessage(null);
                }}
                placeholder={bg.settings.passwordPlaceholder}
                autoCapitalize="none"
                secureTextEntry
                autoComplete="new-password"
                textContentType="newPassword"
              />
              <Input
                label="Confirm password"
                value={confirmPassword}
                onChangeText={(v) => {
                  setConfirmPassword(v);
                  setPasswordMessage(null);
                }}
                placeholder="Confirm password"
                autoCapitalize="none"
                secureTextEntry
                autoComplete="new-password"
                textContentType="newPassword"
              />
              <PrimaryButton
                title={passwordBusy ? bg.settings.setPasswordSaving : 'Change password'}
                variant="ghost"
                loading={passwordBusy}
                disabled={passwordBusy}
                onPress={handleSetPassword}
              />
              {passwordMessage ? (
                <AppText
                  variant="caption"
                  style={{
                    color: passwordMessage.type === 'error' ? palette.danger : palette.success,
                  }}
                >
                  {passwordMessage.text}
                </AppText>
              ) : null}
            </View>
          ) : null}
        </Card>
      </View>

      <View style={styles.section}>
        <SectionLabel>Meal preferences</SectionLabel>
        <Card>
          <MealPreferencesSelector value={draftMealPreferences} onChange={setDraftMealPreferences} />
          <Input
            label={bg.onboarding.allergens}
            value={allergenText}
            onChangeText={(value) => {
              setAllergenText(value);
              setPreferencesMessage(null);
            }}
            placeholder={bg.onboarding.allergensPlaceholder}
          />
          <PrimaryButton
            title="Save preferences"
            variant="brass"
            loading={isSyncing}
            disabled={isSyncing}
            onPress={savePreferences}
          />
          <PrimaryButton
            title={bg.common.cancel}
            variant="ghost"
            disabled={isSyncing}
            onPress={() => {
              setAllergenText(allergens.join(', '));
              setDraftMealPreferences(mealPreferences);
              setPreferencesMessage(null);
            }}
          />
          {preferencesMessage ? <AppText variant="caption" style={{ color: palette.success }}>{preferencesMessage}</AppText> : null}
          {preferencesError ? (
            <AppText variant="caption" style={{ color: palette.danger }}>
              {preferencesError instanceof Error ? preferencesError.message : bg.common.error}
            </AppText>
          ) : null}
        </Card>
      </View>

      <View style={styles.section}>
        <SectionLabel>{bg.settings.sectionTheme}</SectionLabel>
        <Card>
          <View style={styles.themeRow}>
            <AppText variant="body">{bg.settings.theme}</AppText>
            <ThemeToggle />
          </View>
        </Card>
      </View>

      <View style={styles.section}>
        <SectionLabel>{bg.settings.sectionSubscription}</SectionLabel>
        <Card style={{ marginBottom: spacing.md }}>
          <View style={styles.planRow}>
            <AppText variant="body">{bg.settings.plan}</AppText>
            <Badge
              label={planTier === 'premium' ? 'Premium' : 'Free plan'}
              variant={planTier === 'premium' ? 'premium' : 'default'}
            />
          </View>
        </Card>

        <PremiumCtaCard onExplore={openPaywall} />

        <PrimaryButton
          title={restoring ? bg.paywall.restoring : bg.settings.restore}
          variant="ghost"
          onPress={handleRestore}
          style={{ marginTop: spacing.md }}
        />

        <Card style={{ marginTop: spacing.md }}>
          <AppText variant="subtitle">{bg.settings.promoCodeTitle}</AppText>
          <AppText variant="caption" style={{ marginTop: spacing.xs, marginBottom: spacing.sm }}>
            {bg.settings.promoCodeHint}
          </AppText>
          <View style={styles.promoRow}>
            <View style={{ flex: 1 }}>
              <Input
                value={promoCode}
                onChangeText={(v) => {
                  setPromoCode(v);
                  setPromoMessage(null);
                }}
                placeholder={bg.settings.promoCodePlaceholder}
                autoCapitalize="characters"
                autoCorrect={false}
              />
            </View>
            <PrimaryButton
              title={promoBusy ? bg.settings.promoCodeRedeeming : bg.settings.promoCodeRedeem}
              variant="brass"
              compact
              loading={promoBusy}
              disabled={!promoCode.trim() || promoBusy}
              onPress={handleRedeemPromo}
              style={styles.promoBtn}
            />
          </View>
          {promoMessage ? (
            <AppText
              variant="caption"
              style={{
                marginTop: spacing.sm,
                color: promoMessage.type === 'error' ? palette.danger : palette.success,
              }}
            >
              {promoMessage.text}
            </AppText>
          ) : null}
        </Card>
      </View>

      <View style={styles.section}>
        <SectionLabel>{bg.settings.sectionLegal}</SectionLabel>
        <Card>
          <PrimaryButton title={bg.settings.privacy} variant="ghost" onPress={() => open(env.privacyUrl)} />
          <PrimaryButton
            title={bg.settings.terms}
            variant="ghost"
            onPress={() => open(env.termsUrl)}
            style={{ marginTop: spacing.sm }}
          />
          {adPrivacyAvailable ? (
            <>
              <PrimaryButton
                title={bg.settings.adPrivacy}
                variant="ghost"
                onPress={handleAdPrivacy}
                style={{ marginTop: spacing.sm }}
              />
              <AppText variant="caption" style={{ marginTop: spacing.xs }}>
                {bg.settings.adPrivacyHint}
              </AppText>
            </>
          ) : null}
          {__DEV__ && planTier !== 'premium' ? (
            <PrimaryButton
              title={bg.settings.adPrivacyResetDev}
              variant="ghost"
              onPress={handleResetAdConsent}
              style={{ marginTop: spacing.sm }}
            />
          ) : null}
          {adPrivacyMessage ? (
            <AppText
              variant="caption"
              style={{
                marginTop: spacing.sm,
                color: adPrivacyMessage.type === 'error' ? palette.danger : palette.success,
              }}
            >
              {adPrivacyMessage.text}
            </AppText>
          ) : null}
        </Card>
      </View>

      {user ? (
        <>
          <PrimaryButton title={bg.settings.signOut} variant="ghost" onPress={() => void signOut()} />

          <View style={styles.section}>
            <SectionLabel>{bg.settings.sectionDanger}</SectionLabel>
            <Card style={{ borderColor: palette.danger }}>
              <AppText variant="caption" style={{ marginBottom: spacing.md }}>
                {bg.settings.deleteAccountHint}
              </AppText>
              <PrimaryButton
                title={isDeleting ? bg.settings.deleteModalDeleting : bg.settings.deleteAccount}
                variant="ghost"
                icon="⚠️"
                loading={isDeleting}
                disabled={isDeleting}
                onPress={openDeleteModal}
                style={{ borderColor: palette.danger }}
              />
            </Card>
          </View>

          <DeleteAccountModal
            visible={deleteModalOpen}
            busy={isDeleting}
            error={deleteError}
            onClose={() => setDeleteModalOpen(false)}
            onConfirm={handleConfirmDelete}
          />
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.lg },
  section: { gap: spacing.sm },
  themeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  planRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  promoRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  promoBtn: { marginTop: 0 },
  passwordBlock: { marginTop: spacing.md, gap: spacing.sm },
});
