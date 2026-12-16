import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, Switch, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';

import { hasEmailIdentity, signInMethodSummary } from '@/features/auth/accountSignInMethods';
import { useAuthActions } from '@/features/auth/hooks/useAuthActions';
import { useAuthSession } from '@/features/auth/hooks/useAuthSession';
import { PremiumCtaCard } from '@/features/home/components/PremiumCtaCard';
import { GoalSelector } from '@/features/onboarding/components/GoalSelector';
import { AllergenTagField } from '@/features/preferences/components/AllergenTagField';
import { DietTagSelector } from '@/features/preferences/components/DietTagSelector';
import { MealPreferencesSelector } from '@/features/preferences/components/MealPreferencesSelector';
import { SpiceRackModal } from '@/features/preferences/components/SpiceRackModal';
import { usePreferencesSync } from '@/features/preferences/hooks/usePreferencesSync';
import type { MealPreferences } from '@/features/preferences/mealPreferences';
import { DeleteAccountModal } from '@/features/settings/components/DeleteAccountModal';
import { useDeleteAccount } from '@/features/settings/hooks/useDeleteAccount';
import { useRestorePurchases } from '@/features/settings/hooks/useRestorePurchases';
import { getBillingService } from '@/services/billing';
import {
  isAdsPrivacyOptionsRequired,
  openAdsPrivacyOptionsForm,
  resetAdsConsentForTesting,
} from '@/shared/ads/adsConsent';
import { useAnalyticsConsent } from '@/shared/analytics/useAnalyticsConsent';
import { env } from '@/shared/api/env';
import { spiceLabelsForIds } from '@/shared/constants/spices';
import { bg } from '@/shared/i18n/strings';
import { useOnboardingStore } from '@/shared/storage/onboardingStore';
import { subtleShadow } from '@/shared/theme/shadows';
import { radius, spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';
import { Badge } from '@/shared/ui/Badge';
import { Card } from '@/shared/ui/Card';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';
import { ThemeToggle } from '@/shared/ui/ThemeToggle';

function open(url: string) {
  if (!url.startsWith('https://')) return;
  void Linking.openURL(url);
}

function SectionLabel({ children }: { children: string }) {
  const { palette } = useAppTheme();
  return (
    <AppText
      accessibilityRole="header"
      variant="caption"
      style={{
        color: palette.textMuted,
        fontSize: 12,
        fontWeight: '600',
        textTransform: 'uppercase',
        letterSpacing: 1.2,
        paddingHorizontal: spacing.xs,
      }}
    >
      {children}
    </AppText>
  );
}

function GroupedCard({ children }: { children: React.ReactNode }) {
  const { palette, scheme } = useAppTheme();
  return (
    <View style={[styles.groupShadow, subtleShadow(scheme)]}>
      <View style={[styles.group, { backgroundColor: palette.card, borderColor: palette.border }]}>
        {children}
      </View>
    </View>
  );
}

type SettingsRowProps = {
  title: string;
  subtitle?: string;
  onPress: () => void;
  icon?: React.ComponentProps<typeof Ionicons>['name'];
  destructive?: boolean;
  showChevron?: boolean;
  disabled?: boolean;
  external?: boolean;
  /** Renders a switch instead of the chevron; the whole row toggles it. */
  switchValue?: boolean;
};

function SettingsRow({
  title,
  subtitle,
  onPress,
  icon,
  destructive = false,
  showChevron = true,
  disabled = false,
  external = false,
  switchValue,
}: SettingsRowProps) {
  const { palette } = useAppTheme();
  const titleColor = destructive ? palette.danger : palette.text;
  const pressedColor = palette.pressedOverlay;
  const isSwitch = switchValue !== undefined;

  return (
    <Pressable
      accessibilityRole={isSwitch ? 'switch' : external ? 'link' : 'button'}
      accessibilityLabel={subtitle ? `${title}. ${subtitle}` : title}
      accessibilityState={isSwitch ? { disabled, checked: switchValue } : { disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        pressed && !disabled ? { backgroundColor: pressedColor } : null,
        disabled ? styles.rowDisabled : null,
      ]}
    >
      {icon ? <Ionicons name={icon} size={20} color={titleColor} /> : null}
      <View style={styles.rowText}>
        <AppText variant="body" style={[styles.rowTitle, { color: titleColor }]}>
          {title}
        </AppText>
        {subtitle ? <AppText variant="caption">{subtitle}</AppText> : null}
      </View>
      {isSwitch ? (
        <Switch
          value={switchValue}
          onValueChange={onPress}
          disabled={disabled}
          trackColor={{ true: palette.primary, false: palette.border }}
          accessibilityElementsHidden
          importantForAccessibility="no"
        />
      ) : showChevron ? (
        <Ionicons name="chevron-forward" size={18} color={palette.textMuted} />
      ) : null}
    </Pressable>
  );
}

function InsetDivider() {
  const { palette } = useAppTheme();
  return <View style={[styles.divider, { backgroundColor: palette.border }]} />;
}

function GroupedRows({ rows }: { rows: Array<SettingsRowProps | false | null | undefined> }) {
  const visible = rows.filter((row): row is SettingsRowProps => Boolean(row));
  return (
    <GroupedCard>
      {visible.map((row, index) => (
        <React.Fragment key={row.title}>
          {index > 0 ? <InsetDivider /> : null}
          <SettingsRow {...row} />
        </React.Fragment>
      ))}
    </GroupedCard>
  );
}

type Props = {
  onOpenPaywall?: () => void;
};

export function SettingsScreen({ onOpenPaywall }: Props) {
  const { palette } = useAppTheme();
  const { user, userId, signOut } = useAuthSession();
  const analyticsConsent = useAnalyticsConsent(userId);
  const allergens = useOnboardingStore((s) => s.allergens);
  const dietTags = useOnboardingStore((s) => s.dietTags);
  const mealPreferences = useOnboardingStore((s) => s.mealPreferences);
  const spiceRack = useOnboardingStore((s) => s.spiceRack);
  const goals = useOnboardingStore((s) => s.goals);
  const setAllergens = useOnboardingStore((s) => s.setAllergens);
  const setDietTags = useOnboardingStore((s) => s.setDietTags);
  const setMealPreferences = useOnboardingStore((s) => s.setMealPreferences);
  const setSpiceRack = useOnboardingStore((s) => s.setSpiceRack);
  const setGoals = useOnboardingStore((s) => s.setGoals);
  const { syncNow, isSyncing, error: preferencesError } = usePreferencesSync();
  const preferencesStaleNotice = useOnboardingStore((s) => s.preferencesStaleNotice);
  const [draftAllergens, setDraftAllergens] = useState<string[]>(allergens);
  const [draftDietTags, setDraftDietTags] = useState<string[]>(dietTags);
  const [draftMealPreferences, setDraftMealPreferences] = useState<MealPreferences>(mealPreferences);
  const [preferencesMessage, setPreferencesMessage] = useState<string | null>(null);
  const { requestPasswordReset } = useAuthActions();
  const [planTier, setPlanTier] = useState('free');
  const { restoring, restore } = useRestorePurchases(setPlanTier);

  const [resetBusy, setResetBusy] = useState(false);
  const [resetMessage, setResetMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [signOutNotice, setSignOutNotice] = useState<string | null>(null);

  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [spiceRackOpen, setSpiceRackOpen] = useState(false);
  const {
    deleteAccount,
    isDeleting,
    error: deleteError,
    hasApple,
    appleUnavailable,
    clearError,
  } = useDeleteAccount();

  const [contactFailed, setContactFailed] = useState(false);

  const [adPrivacyAvailable, setAdPrivacyAvailable] = useState(false);
  const [adPrivacyMessage, setAdPrivacyMessage] = useState<{
    type: 'success' | 'error';
    text: string;
    source: 'privacy' | 'reset';
  } | null>(null);

  useEffect(() => {
    setDraftAllergens(allergens);
    setDraftDietTags(dietTags);
    setDraftMealPreferences(mealPreferences);
  }, [allergens, dietTags, mealPreferences]);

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

  const handleContact = () => {
    setContactFailed(false);
    // Rejects on devices without a mail app, so the address is then shown to copy.
    void Linking.openURL(`mailto:${env.supportEmail}`).catch(() => setContactFailed(true));
  };

  const handleAdPrivacy = () => {
    setAdPrivacyMessage(null);
    void openAdsPrivacyOptionsForm().then((shown) => {
      if (!shown) {
        setAdPrivacyMessage({ type: 'error', text: bg.settings.adPrivacyError, source: 'privacy' });
      }
    });
  };

  const handleResetAdConsent = () => {
    void resetAdsConsentForTesting().then((done) => {
      setAdPrivacyMessage(
        done
          ? { type: 'success', text: bg.settings.adPrivacyResetDevDone, source: 'reset' }
          : { type: 'error', text: bg.settings.adPrivacyError, source: 'reset' },
      );
    });
  };

  const openPaywall = () => {
    onOpenPaywall?.();
  };

  const shownPreferencesMessage =
    preferencesMessage ?? (preferencesStaleNotice ? bg.settings.preferencesChangedElsewhere : null);

  const savePreferences = () => {
    setPreferencesMessage(null);
    const current = useOnboardingStore.getState();
    const canWrite = current.remoteReconciled && !current.preferencesLoadFailed;
    if (canWrite) {
      setAllergens(draftAllergens);
      setDietTags(draftDietTags);
      setMealPreferences(draftMealPreferences);
    }
    void syncNow()
      .then((result) => {
        if (result.outcome === 'saved') {
          setPreferencesMessage(bg.settings.preferencesSaved);
          return;
        }
        if (result.outcome === 'stale') {
          setPreferencesMessage(result.message);
        }
      })
      .catch(() => undefined);
  };

  const handleResetPassword = () => {
    const email = user?.email;
    if (!email || resetBusy) return;
    setResetBusy(true);
    setResetMessage(null);
    void requestPasswordReset(email)
      .then(() => setResetMessage({ type: 'success', text: bg.auth.resetEmailSent }))
      .catch((e: unknown) =>
        setResetMessage({ type: 'error', text: e instanceof Error ? e.message : bg.common.error }),
      )
      .finally(() => setResetBusy(false));
  };

  const signInMethods = signInMethodSummary(user);
  const canResetPassword = hasEmailIdentity(user);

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
          {signInMethods ? (
            <AppText variant="muted">
              {bg.settings.signedInWith} {signInMethods}
            </AppText>
          ) : null}
          {canResetPassword ? (
            <View style={styles.passwordBlock}>
              <PrimaryButton
                title={resetBusy ? bg.settings.resetPasswordSending : bg.settings.resetPassword}
                variant="secondary"
                loading={resetBusy}
                disabled={resetBusy}
                onPress={handleResetPassword}
              />
              {resetMessage ? (
                <AppText
                  variant="caption"
                  style={{
                    color: resetMessage.type === 'error' ? palette.danger : palette.success,
                  }}
                >
                  {resetMessage.text}
                </AppText>
              ) : null}
            </View>
          ) : null}
        </Card>
      </View>

      <View style={styles.section}>
        <SectionLabel>{bg.settings.spiceRack}</SectionLabel>
        <Card>
          <View style={styles.spiceRack}>
            <AppText variant="muted">
              {spiceRack.length === 0 ? bg.settings.spiceRackEmpty : spiceLabelsForIds(spiceRack).join(', ')}
            </AppText>
            <PrimaryButton
              title={bg.settings.spiceRackOpen}
              variant="secondary"
              onPress={() => setSpiceRackOpen(true)}
            />
          </View>
        </Card>
        <SpiceRackModal
          visible={spiceRackOpen}
          selectedIds={spiceRack}
          onChange={setSpiceRack}
          onClose={() => setSpiceRackOpen(false)}
        />
      </View>

      <View style={styles.section}>
        <SectionLabel>{bg.suggestions.mealPreferences}</SectionLabel>
        <View style={styles.preferenceStack}>
          <Card>
            <View style={styles.preferenceCard}>
              <AppText variant="label">{bg.settings.goals}</AppText>
              <GoalSelector value={goals} onChange={setGoals} />
            </View>
          </Card>
          <Card>
            <View style={styles.preferenceCard}>
              <AppText variant="label">{bg.settings.dietaryAndAllergies}</AppText>
              <DietTagSelector
                value={draftDietTags}
                onChange={(value) => {
                  setDraftDietTags(value);
                  setPreferencesMessage(null);
                }}
              />
              <AllergenTagField
                value={draftAllergens}
                onChange={(value) => {
                  setDraftAllergens(value);
                  setPreferencesMessage(null);
                }}
              />
            </View>
          </Card>
          <Card>
            <View style={styles.preferenceCard}>
              <AppText variant="label">{bg.settings.kitchenAndHousehold}</AppText>
              <MealPreferencesSelector
                groupIds={['servings', 'equipment']}
                value={draftMealPreferences}
                onChange={(value) => {
                  setDraftMealPreferences(value);
                  setPreferencesMessage(null);
                }}
              />
            </View>
          </Card>
          <Card>
            <View style={styles.preferenceCard}>
              <AppText variant="label">{bg.settings.tasteAndBudget}</AppText>
              <MealPreferencesSelector
                groupIds={['cuisine', 'spice_level', 'budget']}
                value={draftMealPreferences}
                onChange={(value) => {
                  setDraftMealPreferences(value);
                  setPreferencesMessage(null);
                }}
              />
            </View>
          </Card>
          <PrimaryButton
            title={bg.settings.savePreferences}
            variant="brass"
            loading={isSyncing}
            disabled={isSyncing}
            onPress={savePreferences}
          />
          <PrimaryButton
            title={bg.common.cancel}
            variant="secondary"
            disabled={isSyncing}
            onPress={() => {
              setDraftAllergens(allergens);
              setDraftDietTags(dietTags);
              setDraftMealPreferences(mealPreferences);
              setPreferencesMessage(null);
            }}
          />
          {shownPreferencesMessage ? (
            <AppText
              variant="caption"
              style={{
                color:
                  shownPreferencesMessage === bg.settings.preferencesChangedElsewhere
                    ? palette.warningText
                    : palette.success,
              }}
            >
              {shownPreferencesMessage}
            </AppText>
          ) : null}
          {preferencesError ? (
            <AppText variant="caption" style={{ color: palette.danger }}>
              {preferencesError instanceof Error ? preferencesError.message : bg.common.error}
            </AppText>
          ) : null}
        </View>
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
          variant="secondary"
          onPress={() => void restore()}
          disabled={restoring}
          style={{ marginTop: spacing.md }}
        />
      </View>

      <View style={styles.section}>
        <SectionLabel>{bg.settings.sectionLegal}</SectionLabel>
        <GroupedRows
          rows={[
            {
              title: bg.settings.privacy,
              onPress: () => open(env.privacyUrl),
              external: true,
            },
            {
              title: bg.settings.terms,
              onPress: () => open(env.termsUrl),
              external: true,
            },
            env.supportEmail
              ? {
                  title: bg.settings.contactUs,
                  onPress: handleContact,
                  external: true,
                }
              : null,
            userId
              ? {
                  title: bg.settings.analyticsConsent,
                  subtitle: bg.settings.analyticsConsentHint,
                  switchValue: analyticsConsent.consent === true,
                  // Off until loaded, so a stale "off" is never saved over the account's choice.
                  disabled: analyticsConsent.consent === undefined || analyticsConsent.isSaving,
                  onPress: () => analyticsConsent.setConsent(analyticsConsent.consent !== true),
                }
              : null,
            adPrivacyAvailable
              ? {
                  title: bg.settings.adPrivacy,
                  subtitle: bg.settings.adPrivacyHint,
                  onPress: handleAdPrivacy,
                }
              : null,
          ]}
        />
        {contactFailed ? (
          <AppText selectable variant="caption" style={{ color: palette.danger }}>
            {`${bg.settings.contactUsError} ${env.supportEmail}`}
          </AppText>
        ) : null}
        {analyticsConsent.saveFailed ? (
          <AppText variant="caption" style={{ color: palette.danger }}>
            {bg.settings.analyticsConsentError}
          </AppText>
        ) : null}
        {adPrivacyMessage?.source === 'privacy' ? (
          <AppText
            variant="caption"
            style={{ color: adPrivacyMessage.type === 'error' ? palette.danger : palette.success }}
          >
            {adPrivacyMessage.text}
          </AppText>
        ) : null}
      </View>

      {signOutNotice ? (
        <AppText variant="caption" style={{ color: palette.textMuted }}>
          {signOutNotice}
        </AppText>
      ) : null}

      {user ? (
        <>
          <GroupedCard>
            <SettingsRow
              title={bg.settings.signOut}
              icon="log-out-outline"
              showChevron={false}
              onPress={() => {
                void signOut().then((notice) => {
                  if (notice) setSignOutNotice(notice);
                });
              }}
            />
          </GroupedCard>

          <View style={styles.section}>
            <SectionLabel>{bg.settings.sectionDanger}</SectionLabel>
            <GroupedCard>
              <SettingsRow
                title={isDeleting ? bg.settings.deleteModalDeleting : bg.settings.deleteAccount}
                icon="trash-outline"
                destructive
                disabled={isDeleting}
                onPress={openDeleteModal}
              />
            </GroupedCard>
            <AppText variant="caption" style={styles.footerNote}>
              {bg.settings.deleteAccountHint}
            </AppText>
          </View>

          <DeleteAccountModal
            visible={deleteModalOpen}
            busy={isDeleting}
            error={deleteError}
            appleAccount={hasApple}
            appleUnavailable={appleUnavailable}
            onClose={() => setDeleteModalOpen(false)}
            onConfirm={handleConfirmDelete}
          />
        </>
      ) : null}

      {__DEV__ && planTier !== 'premium' ? (
        <View style={styles.section}>
          <View style={styles.devHeader}>
            <SectionLabel>{bg.settings.sectionDeveloper}</SectionLabel>
            <Badge label="DEV" />
          </View>
          <GroupedCard>
            <SettingsRow
              title={bg.settings.adPrivacyResetDev}
              showChevron={false}
              onPress={handleResetAdConsent}
            />
          </GroupedCard>
          {adPrivacyMessage?.source === 'reset' ? (
            <AppText
              variant="caption"
              style={{ color: adPrivacyMessage.type === 'error' ? palette.danger : palette.success }}
            >
              {adPrivacyMessage.text}
            </AppText>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.lg },
  section: { gap: spacing.sm },
  preferenceStack: { gap: spacing.md },
  preferenceCard: { gap: spacing.md },
  spiceRack: { gap: spacing.md },
  themeRow: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  planRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  passwordBlock: { marginTop: spacing.md, gap: spacing.sm },
  groupShadow: { borderRadius: radius.lg },
  group: {
    borderWidth: 1,
    borderRadius: radius.lg,
    overflow: 'hidden',
  },
  row: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    gap: spacing.md,
  },
  rowDisabled: { opacity: 0.5 },
  rowText: { flex: 1, gap: spacing.xxs },
  rowTitle: { fontWeight: '500' },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginHorizontal: spacing.lg,
  },
  footerNote: { paddingHorizontal: spacing.xs },
  devHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
});
