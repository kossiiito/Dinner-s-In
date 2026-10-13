import { Ionicons } from '@expo/vector-icons';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { FamilyStackParamList } from '@/app/navigation/types';
import { useAuthSession } from '@/features/auth/hooks/useAuthSession';
import { useFamilySelectionStore } from '@/features/family/state/familySelectionStore';
import { useProfileAvatarStore } from '@/features/family/state/profileAvatarStore';
import { useHouseholdProfiles } from '@/features/family/state/useHouseholdProfiles';
import type { MemberProfile, MemberProfileInput } from '@/features/family/types';
import { HouseholdProfileForm } from '@/features/family/components/HouseholdProfileForm';
import { ProfileAvatar } from '@/features/family/components/ProfileAvatar';
import {
  emptyHouseholdProfileForm,
  householdFormFromProfile,
  type HouseholdProfileFormState,
} from '@/features/family/profileTags';
import { getBillingService } from '@/services/billing';
import { PLAN_LIMITS } from '@/shared/constants/planLimits';
import { bg } from '@/shared/i18n/strings';
import { isQuotaExceededError } from '@/shared/utils/quotaErrors';
import { spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';
import { Badge } from '@/shared/ui/Badge';
import { Card } from '@/shared/ui/Card';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';
import { showAppDialog } from '@/shared/ui/dialog/showAppDialog';
import { Screen } from '@/shared/ui/Screen';
import { ScreenHeader } from '@/shared/ui/ScreenHeader';

type Props = NativeStackScreenProps<FamilyStackParamList, 'FamilyProfiles'>;

export function FamilyProfilesScreen({ navigation }: Props) {
  const { palette } = useAppTheme();
  const { userId } = useAuthSession();
  const { profiles, isLoading, createProfile, updateProfile, deleteProfile, isSaving } =
    useHouseholdProfiles();
  const activeProfileIds = useFamilySelectionStore((s) => s.activeProfileIds);
  const avatarSelections = useProfileAvatarStore((s) => s.avatars);
  const setAvatar = useProfileAvatarStore((s) => s.setAvatar);
  const toggleProfile = useFamilySelectionStore((s) => s.toggleProfile);
  const clearProfile = useFamilySelectionStore((s) => s.clearProfile);

  const [isPremium, setIsPremium] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<HouseholdProfileFormState>(emptyHouseholdProfileForm);

  useEffect(() => {
    void getBillingService()
      .getPlanTier()
      .then((tier) => setIsPremium(tier === 'premium'));
  }, []);

  const openPaywall = () => {
    navigation.getParent()?.getParent()?.navigate('Paywall' as never);
  };

  const startCreate = () => {
    if (!isPremium && profiles.length >= PLAN_LIMITS.free.familyProfiles) {
      openPaywall();
      return;
    }
    setEditingId(null);
    setForm(emptyHouseholdProfileForm);
    setShowForm(true);
  };

  const startEdit = (profile: MemberProfile) => {
    if (!isPremium) {
      showAppDialog({
        title: bg.family.editPremiumTitle,
        message: bg.family.editPremiumBody,
        actions: [
          { label: bg.family.viewPremium, tone: 'primary', icon: 'star-outline', onPress: openPaywall },
          { label: bg.family.cancel, tone: 'cancel' },
        ],
      });
      return;
    }
    setEditingId(profile.id);
    setForm(householdFormFromProfile(profile, avatarSelections[profile.id]));
    setShowForm(true);
  };

  const cancelForm = () => {
    setShowForm(false);
    setEditingId(null);
    setForm(emptyHouseholdProfileForm);
  };

  const submitForm = (ageYears: number | null) => {
    const name = form.displayName.trim();
    if (!name) {
      showAppDialog({ title: bg.family.nameRequired });
      return;
    }

    const input: MemberProfileInput = {
      displayName: name,
      kind: form.kind,
      allergies: form.allergies,
      dislikes: form.dislikes,
      likes: form.likes,
      notes: form.notes.trim() || null,
      ageYears,
    };

    showAppDialog({
      title: bg.family.saveConfirmTitle,
      message: bg.family.saveConfirmBody,
      actions: [
        { label: bg.family.cancel, tone: 'cancel' },
        {
          label: bg.family.confirm,
          tone: 'primary',
          onPress: () => {
            const action = editingId ? updateProfile(editingId, input) : createProfile(input);
            void action
              .then((profileId) => {
                const savedId = editingId ?? profileId;
                if (savedId && form.avatarId) setAvatar(savedId, form.avatarId);
                cancelForm();
              })
              .catch((error: unknown) => {
                const message = error instanceof Error ? error.message : bg.common.error;
                if (isQuotaExceededError(message)) {
                  openPaywall();
                  return;
                }
                showAppDialog({ title: bg.common.error, message });
              });
          },
        },
      ],
    });
  };

  const confirmDelete = (profile: MemberProfile) => {
    showAppDialog({
      title: bg.family.deleteConfirmTitle,
      message: bg.family.deleteConfirmBody,
      actions: [
        { label: bg.family.cancel, tone: 'cancel' },
        {
          label: bg.family.delete,
          tone: 'destructive',
          icon: 'trash-outline',
          onPress: () => {
            clearProfile(profile.id);
            void deleteProfile(profile.id).catch((error: unknown) => {
              showAppDialog({
                title: bg.common.error,
                message: error instanceof Error ? error.message : bg.common.error,
              });
            });
          },
        },
      ],
    });
  };

  const openProfileActions = (profile: MemberProfile) => {
    showAppDialog({
      presentation: 'sheet',
      title: profile.displayName,
      message: bg.family.profileActions,
      actions: [
        {
          label: isPremium ? bg.family.editProfileAction : bg.family.editPremiumLocked,
          tone: 'primary',
          icon: isPremium ? 'pencil-outline' : 'star-outline',
          onPress: () => startEdit(profile),
        },
        {
          label: bg.family.deleteProfileAction,
          tone: 'destructive',
          icon: 'trash-outline',
          onPress: () => confirmDelete(profile),
        },
        { label: bg.family.cancel, tone: 'cancel' },
      ],
    });
  };

  const kindLabel = useMemo(
    () => ({
      child: bg.family.kindChild,
      baby: bg.family.kindBaby,
      adult_guest: bg.family.kindAdultGuest,
      self: bg.family.kindChild,
    }),
    [],
  );

  return (
    <Screen scroll padded edges={['top', 'left', 'right']}>
      <ScreenHeader showBack />

      <View style={styles.content}>
        {!userId ? (
          <Card>
            <AppText style={{ color: palette.danger }}>{bg.family.signIn}</AppText>
          </Card>
        ) : null}

        {userId && !showForm ? (
          <PrimaryButton title={bg.family.addProfile} variant="primary" onPress={startCreate} />
        ) : null}

        {showForm ? (
          <Card>
            <AppText variant="subtitle">{editingId ? bg.family.editProfile : bg.family.addProfile}</AppText>
            <View style={{ marginTop: spacing.md }}>
              <HouseholdProfileForm
                value={form}
                saving={isSaving}
                onChange={setForm}
                onSubmit={submitForm}
                onCancel={cancelForm}
              />
            </View>
          </Card>
        ) : null}

        {!isLoading && userId && profiles.length === 0 && !showForm ? (
          <Card>
            <AppText variant="subtitle">{bg.family.noProfiles}</AppText>
          </Card>
        ) : null}

        {profiles.map((profile) => {
          const active = activeProfileIds.includes(profile.id);
          return (
            <Card key={profile.id} style={active ? { borderColor: palette.primary, backgroundColor: palette.primaryMuted } : undefined}>
              <View style={styles.profileHeader}>
                <ProfileAvatar
                  profileId={profile.id}
                  avatarId={avatarSelections[profile.id]}
                  selected={active}
                  onPress={() => toggleProfile(profile.id)}
                  size="small"
                  accessibilityLabel={`${profile.displayName}, ${active ? 'selected' : 'select'}`}
                />
                <View style={{ flex: 1 }}>
                  <AppText variant="subtitle">{profile.displayName}</AppText>
                  <View style={styles.badgeRow}>
                    <Badge label={kindLabel[profile.kind]} />
                    {profile.ageYears != null ? <Badge label={`${profile.ageYears}y`} /> : null}
                  </View>
                </View>
                <Pressable onPress={() => toggleProfile(profile.id)} hitSlop={10} accessibilityRole="checkbox" accessibilityState={{ checked: active }} accessibilityLabel={`${profile.displayName}: ${active ? bg.family.selectedProfile : bg.family.selectProfile}`}>
                  <Ionicons
                    name={active ? 'checkmark-circle' : 'ellipse-outline'}
                    size={26}
                    color={active ? palette.primary : palette.textMuted}
                  />
                </Pressable>
              </View>
              {profile.allergies.length > 0 ? (
                <AppText variant="muted" style={{ marginTop: spacing.sm }}>
                  {bg.family.allergies}: {profile.allergies.join(', ')}
                </AppText>
              ) : null}
              {profile.dislikes.length > 0 ? (
                <AppText variant="muted">
                  {bg.family.dislikes}: {profile.dislikes.join(', ')}
                </AppText>
              ) : null}
              {profile.likes.length > 0 ? (
                <AppText variant="muted">
                  {bg.family.likes}: {profile.likes.join(', ')}
                </AppText>
              ) : null}
              {profile.notes ? <AppText variant="caption">{profile.notes}</AppText> : null}

              <Pressable
                onPress={() => openProfileActions(profile)}
                style={styles.actionsButton}
                accessibilityRole="button"
                accessibilityLabel={`${bg.family.profileActions}: ${profile.displayName}`}
                accessibilityHint="Opens edit and delete actions"
              >
                <Ionicons name="ellipsis-horizontal" size={20} color={palette.text} />
                <AppText variant="label">{bg.family.profileActions}</AppText>
              </Pressable>
            </Card>
          );
        })}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { marginTop: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxxl },
  profileHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  badgeRow: { flexDirection: 'row', gap: spacing.xs, marginTop: spacing.xs, flexWrap: 'wrap' },
  actionsButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, marginTop: spacing.md, minHeight: 44, borderRadius: 14, borderWidth: 1, borderColor: 'rgba(201, 98, 64, 0.35)' },
});
