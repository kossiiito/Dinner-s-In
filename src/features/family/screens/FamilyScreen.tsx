import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, ScrollViewInstance, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import type { FamilyStackParamList } from '@/app/navigation/types';
import { useAuthSession } from '@/features/auth/hooks/useAuthSession';
import { useDinnerShare } from '@/features/family/state/useDinnerShare';
import { useFamilySelectionStore } from '@/features/family/state/familySelectionStore';
import { useProfileAvatarStore } from '@/features/family/state/profileAvatarStore';
import { useHouseholdProfiles } from '@/features/family/state/useHouseholdProfiles';
import type { MemberProfileInput, MemberProfileKind } from '@/features/family/types';
import { CombinedRestrictions } from '@/features/family/components/CombinedRestrictions';
import { isInviteCode, normalizeInviteCodeInput } from '@/features/family/inviteCode';
import { HouseholdProfileForm } from '@/features/family/components/HouseholdProfileForm';
import { ProfileAvatar } from '@/features/family/components/ProfileAvatar';
import {
  emptyHouseholdProfileForm,
  householdFormFromProfile,
  type HouseholdProfileFormState,
} from '@/features/family/profileTags';
import { getBillingService } from '@/services/billing';
import { recordFreemiumAction } from '@/shared/ads/interstitialAds';
import { PLAN_LIMITS } from '@/shared/constants/planLimits';
import { bg } from '@/shared/i18n/strings';
import { radius, spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { isQuotaExceededError } from '@/shared/utils/quotaErrors';
import { showAppDialog } from '@/shared/ui/dialog/showAppDialog';
import { AppText } from '@/shared/ui/AppText';
import { Card } from '@/shared/ui/Card';
import { ErrorBanner } from '@/shared/ui/ErrorBanner';
import { Input } from '@/shared/ui/Input';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';
import { Screen, useScreenTopInset } from '@/shared/ui/Screen';
import { SkeletonCard, SkeletonLines } from '@/shared/ui/Skeleton';
import { useFloatingTabBarInset } from '@/shared/ui/useFloatingTabBarInset';
import { useRefresh } from '@/shared/ui/useRefresh';
import { resolveViewState } from '@/shared/utils/viewState';

type Props = NativeStackScreenProps<FamilyStackParamList, 'FamilyHub'>;

const errorMessage = (cause: unknown, fallback: string = bg.common.error) => cause instanceof Error ? cause.message : fallback;
const kindLabel = (kind: MemberProfileKind) => kind === 'adult_guest' ? bg.family.kindAdultGuest : kind === 'baby' ? bg.family.kindBaby : bg.family.kindChild;

export function FamilyScreen({ navigation }: Props) {
  const { palette } = useAppTheme();
  const topInset = useScreenTopInset();
  const tabInset = useFloatingTabBarInset();
  const { userId, isLoading: authLoading } = useAuthSession();
  const profilesQuery = useHouseholdProfiles();
  const activeProfileIds = useFamilySelectionStore((state) => state.activeProfileIds);
  const avatarSelections = useProfileAvatarStore((state) => state.avatars);
  const setAvatar = useProfileAvatarStore((state) => state.setAvatar);
  const toggleProfile = useFamilySelectionStore((state) => state.toggleProfile);
  const clearProfile = useFamilySelectionStore((state) => state.clearProfile);
  const setActiveShareId = useFamilySelectionStore((state) => state.setActiveShareId);
  const share = useDinnerShare();
  const { refreshing, onRefresh, refreshControl } = useRefresh(() =>
    Promise.all([profilesQuery.refetch(), share.refetch()]),
  );
  const [isPremium, setIsPremium] = useState(false);
  const [checkingPlan, setCheckingPlan] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<HouseholdProfileFormState>(emptyHouseholdProfileForm);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const joinFocused = useRef(false);

  useEffect(() => {
    void getBillingService().getPlanTier().then((tier) => setIsPremium(tier === 'premium')).finally(() => setCheckingPlan(false));
  }, []);

  const openPaywall = () => navigation.getParent()?.getParent()?.navigate('Paywall' as never);
  const closeForm = () => { setShowForm(false); setEditingId(null); setForm(emptyHouseholdProfileForm); };
  const startCreate = () => {
    if (checkingPlan) return;
    if (!isPremium && profilesQuery.profiles.length >= PLAN_LIMITS.free.familyProfiles) { openPaywall(); return; }
    setEditingId(null); setForm(emptyHouseholdProfileForm); setShowForm(true);
  };
  const submitProfile = (ageYears: number | null) => {
    if (!form.displayName.trim()) { showAppDialog({ title: bg.family.nameRequired }); return; }
    const input: MemberProfileInput = {
      displayName: form.displayName.trim(), kind: form.kind, ageYears,
      allergies: form.allergies, dislikes: form.dislikes, likes: form.likes, notes: form.notes.trim() || null,
    };
    const save = () => {
      void (editingId ? profilesQuery.updateProfile(editingId, input) : profilesQuery.createProfile(input))
        .then((profileId) => {
          const savedId = editingId ?? profileId;
          if (savedId && form.avatarId) setAvatar(savedId, form.avatarId);
          closeForm();
        }).catch((cause: unknown) => showAppDialog({ title: bg.common.error, message: errorMessage(cause) }));
    };
    showAppDialog({
      title: bg.family.saveConfirmTitle,
      message: bg.family.saveConfirmBody,
      actions: [
        { label: bg.family.cancel, tone: 'cancel' },
        { label: bg.family.confirm, tone: 'primary', onPress: save },
      ],
    });
  };
  const handleCreate = () => {
    setError(null);
    void share.createShare().then(() => recordFreemiumAction('dinner_share_create')).catch((cause: unknown) => {
      const message = errorMessage(cause);
      if (isQuotaExceededError(message)) openPaywall(); else setError(message);
    });
  };
  const handleJoin = () => {
    const normalizedCode = normalizeInviteCodeInput(code);
    if (!isInviteCode(normalizedCode)) {
      setError(bg.family.invalidCode);
      return;
    }
    setError(null);
    void share.joinShare(normalizedCode).then(() => { setCode(''); void recordFreemiumAction('dinner_share_join'); }).catch((cause: unknown) => {
      const message = errorMessage(cause, bg.family.invalidCode);
      if (message.includes('join_rate_limited')) {
        setError(bg.family.joinRateLimited);
        return;
      }
      if (message.includes('share_full')) {
        setError(bg.family.shareFull);
        return;
      }
      if (isQuotaExceededError(message)) openPaywall(); else setError(message);
    });
  };
  const openProfileActions = (profile: (typeof profilesQuery.profiles)[number]) => {
    const edit = () => {
      if (!isPremium) { openPaywall(); return; }
      setEditingId(profile.id);
      setForm(householdFormFromProfile(profile, avatarSelections[profile.id] ?? 'sun'));
      setShowForm(true);
    };
    showAppDialog({
      presentation: 'sheet',
      title: profile.displayName,
      message: bg.family.profileActions,
      actions: [
        {
          label: isPremium ? bg.family.editProfileAction : bg.family.editPremiumLocked,
          tone: 'primary',
          icon: isPremium ? 'pencil-outline' : 'star-outline',
          onPress: edit,
        },
        {
          label: bg.family.deleteProfileAction,
          tone: 'destructive',
          icon: 'trash-outline',
          onPress: () =>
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
                    void profilesQuery.deleteProfile(profile.id).catch((cause: unknown) =>
                      showAppDialog({ title: bg.common.error, message: errorMessage(cause) }),
                    );
                  },
                },
              ],
            }),
        },
        { label: bg.family.cancel, tone: 'cancel' },
      ],
    });
  };
  const attached = new Set((share.summary?.profiles ?? []).map((profile) => profile.id));
  const isHost = Boolean(share.summary && userId && share.summary.share.hostUserId === userId);
  const codeReady = isInviteCode(code);
  const profilesState = resolveViewState({
    // The profiles query stays disabled until auth resolves.
    isLoading: profilesQuery.isLoading || authLoading,
    error: profilesQuery.error,
    hasData: profilesQuery.profiles.length > 0,
  });
  const shareState = resolveViewState({
    isLoading: share.isLoadingActive,
    error: share.activeShareError,
    hasData: Boolean(share.activeShareId),
  });
  const shareError = share.activeShareError ?? share.summaryError;

  return (
    <Screen keyboard padded edges={['left', 'right']} statusBarBackground>
      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        // Android only scrolls a focused input flush with the keyboard. The join
        // row is last, so scroll to the end once the keyboard shrinks the view.
        // The delay lets the native focus scroll finish first, or it wins.
        onLayout={() => {
          if (joinFocused.current) setTimeout(() => scrollRef.current?.scrollToEnd(), 100);
        }}
        contentContainerStyle={[styles.content, { paddingTop: topInset, paddingBottom: tabInset }]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        refreshControl={refreshControl}
      >
        {!userId && !authLoading ? <Card><AppText style={{ color: palette.danger }}>{bg.family.signIn}</AppText></Card> : null}
        <View style={styles.sectionHeading}>
          <AppText variant="subtitle" style={styles.sectionTitle}>{bg.family.profilesTitle}</AppText>
          {userId && !showForm ? (
            <Pressable
              onPress={startCreate}
              hitSlop={8}
              style={[styles.addButton, { borderColor: palette.border }]}
              accessibilityRole="button"
              accessibilityLabel={bg.family.addProfile}
            >
              <Ionicons name="add" size={22} color={palette.text} />
            </Pressable>
          ) : null}
        </View>
        {profilesQuery.error ? (
          <ErrorBanner error={profilesQuery.error} onRetry={onRefresh} retrying={refreshing} />
        ) : null}
        {profilesState === 'error' && !showForm ? null : <Card>
          {showForm ? (
            <HouseholdProfileForm
              value={form}
              saving={profilesQuery.isSaving}
              onChange={setForm}
              onSubmit={submitProfile}
              onCancel={closeForm}
            />
          ) : null}
          {profilesState === 'loading' ? <SkeletonLines /> : null}
          {!showForm && profilesState === 'empty' ? (
            <AppText variant="muted">{bg.family.noProfiles}</AppText>
          ) : null}
          {profilesQuery.profiles.map((profile, index) => {
            const selected = activeProfileIds.includes(profile.id);
            return (
              <View
                key={profile.id}
                style={[
                  styles.profile,
                  index > 0 || showForm ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.border } : null,
                ]}
              >
                <View style={styles.profileHeader}>
                  <ProfileAvatar profileId={profile.id} avatarId={avatarSelections[profile.id]} selected={selected} onPress={() => toggleProfile(profile.id)} size="small" accessibilityLabel={`${profile.displayName}, ${selected ? bg.family.selectedProfile : bg.family.selectProfile}`} />
                  <Pressable style={styles.profileIdentity} onPress={() => toggleProfile(profile.id)} accessibilityRole="radio" accessibilityState={{ selected }} accessibilityLabel={`${profile.displayName}, ${selected ? bg.family.selectedProfile : bg.family.selectProfile}`}>
                    <AppText variant="subtitle">{profile.displayName}</AppText>
                    <AppText variant="muted">{kindLabel(profile.kind)}{profile.ageYears != null ? ` · ${profile.ageYears}y` : ''}</AppText>
                    {selected ? (
                      <View style={[styles.selectedPill, { backgroundColor: palette.primaryMuted }]}>
                        <AppText variant="caption" style={{ color: palette.brassText }}>{bg.family.selectedProfile}</AppText>
                      </View>
                    ) : null}
                    {profile.allergies.length > 0 ? <AppText variant="muted">{bg.family.allergies}: {profile.allergies.join(', ')}</AppText> : null}
                  </Pressable>
                  <Pressable onPress={() => openProfileActions(profile)} hitSlop={8} style={styles.moreButton} accessibilityRole="button" accessibilityLabel={`${bg.family.profileActions}: ${profile.displayName}`} accessibilityHint={bg.family.profileActionsHint}>
                    <Ionicons name="ellipsis-horizontal" size={22} color={palette.text} />
                  </Pressable>
                </View>
              </View>
            );
          })}
        </Card>}
        <View style={styles.sectionHeading}>
          <AppText variant="subtitle" style={styles.sectionTitle}>{bg.family.shareTitle}</AppText>
        </View>
        {error ? <Card><AppText style={{ color: palette.danger }}>{error}</AppText></Card> : null}
        {shareError ? (
          <ErrorBanner error={shareError} onRetry={onRefresh} retrying={refreshing} />
        ) : null}
        {userId && shareState === 'loading' ? <SkeletonCard /> : null}
        {userId && shareState === 'empty' ? (
          <Card>
            <View style={styles.shareIntro}>
              <View style={[styles.shareIcon, { backgroundColor: palette.primaryMuted }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                <Ionicons name="restaurant-outline" size={28} color={palette.primary} />
              </View>
              <AppText variant="subtitle" style={styles.centered}>{bg.family.noActiveShare}</AppText>
              <AppText variant="muted" style={styles.shareSubtext}>{bg.family.createOrJoin}</AppText>
            </View>
            <PrimaryButton
              title={share.isCreating ? bg.family.creating : bg.family.createShare}
              loading={share.isCreating}
              onPress={handleCreate}
              style={styles.shareAction}
            />
            <View style={styles.dividerRow}>
              <View style={[styles.dividerLine, { backgroundColor: palette.border }]} />
              <AppText variant="caption" style={styles.dividerLabel}>{bg.family.joinWithCodeHint}</AppText>
              <View style={[styles.dividerLine, { backgroundColor: palette.border }]} />
            </View>
            <View style={styles.joinRow}>
              <View style={styles.joinInput}>
                <Input
                  placeholder={bg.family.inviteCodePlaceholder}
                  value={code}
                  onChangeText={(value) => setCode(normalizeInviteCodeInput(value))}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  maxLength={8}
                  onFocus={() => { joinFocused.current = true; }}
                  onBlur={() => { joinFocused.current = false; }}
                />
              </View>
              <PrimaryButton
                title={share.isJoining ? bg.family.joining : bg.family.join}
                variant="secondary"
                loading={share.isJoining}
                disabled={!codeReady}
                onPress={handleJoin}
              />
            </View>
          </Card>
        ) : null}
        {share.activeShareId && !share.summary && !share.summaryError ? <SkeletonCard /> : null}
        {share.summary ? <Card>
          <AppText variant="subtitle">{bg.family.activeShareTitle}</AppText>
          {isHost ? <AppText variant="title" style={styles.inviteCode}>{share.summary.share.inviteCode}</AppText> : null}
          {isHost ? <AppText variant="caption">{bg.family.shareCodeHint}</AppText> : null}
          <AppText variant="subtitle" style={styles.blockGap}>{bg.family.membersTitle}</AppText>
          {share.summary.members.map((member) => <AppText key={member.userId} variant="muted">{member.displayName ?? bg.family.unnamedMember} ({member.userId === share.summary?.share.hostUserId ? bg.family.hostLabel : bg.family.guestLabel})</AppText>)}
          <CombinedRestrictions merged={share.summary.merged} style={styles.blockGap} />
          {profilesQuery.profiles.length > 0 ? <View style={styles.blockGap}><AppText variant="subtitle">{bg.family.includeProfiles}</AppText>{profilesQuery.profiles.map((profile) => <View key={profile.id} style={styles.toggle}><AppText variant="muted" style={styles.toggleLabel}>{profile.displayName}</AppText><PrimaryButton title={attached.has(profile.id) ? '✓' : '+'} compact variant={attached.has(profile.id) ? 'secondary' : 'ghost'} onPress={() => { setError(null); const shareId = share.summary!.share.id; const action = attached.has(profile.id) ? share.detachProfile(shareId, profile.id) : share.attachProfile(shareId, profile.id); void action.catch((cause: unknown) => setError(errorMessage(cause))); }} /></View>)}</View> : null}
          {isHost ? <PrimaryButton title={bg.family.goToSuggestions} onPress={() => navigation.getParent()?.navigate('Suggestions' as never)} style={styles.blockGap} /> : null}
          {isHost ? <PrimaryButton title={bg.family.endShare} variant="secondary" disabled={share.isLeavingOrEnding} style={styles.blockGap} onPress={() => showAppDialog({
            title: bg.family.endConfirmTitle,
            message: bg.family.endConfirmBody,
            actions: [
              { label: bg.family.cancel, tone: 'cancel' },
              { label: bg.family.endShare, tone: 'destructive', onPress: () => { setActiveShareId(null); void share.endShare(share.summary!.share.id); } },
            ],
          })} /> : <PrimaryButton title={bg.family.leaveShare} variant="secondary" disabled={share.isLeavingOrEnding} style={styles.blockGap} onPress={() => showAppDialog({
            title: bg.family.leaveConfirmTitle,
            message: bg.family.leaveConfirmBody,
            actions: [
              { label: bg.family.cancel, tone: 'cancel' },
              { label: bg.family.leaveShare, tone: 'destructive', onPress: () => { setActiveShareId(null); void share.leaveShare(share.summary!.share.id); } },
            ],
          })} />}
        </Card> : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: { gap: spacing.md },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.xs },
  sectionTitle: { flex: 1 },
  addButton: { width: 44, height: 44, borderRadius: radius.lg, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  profile: { paddingVertical: spacing.md },
  profileHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  profileIdentity: { flex: 1, gap: spacing.xs },
  moreButton: { width: 44, height: 44, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  selectedPill: { alignSelf: 'flex-start', borderRadius: radius.pill, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs },
  shareIntro: { alignItems: 'center', gap: spacing.sm },
  shareIcon: { width: 64, height: 64, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.xs },
  centered: { textAlign: 'center' },
  shareSubtext: { textAlign: 'center', maxWidth: 260 },
  shareAction: { marginTop: spacing.md },
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.lg },
  dividerLine: { flex: 1, height: StyleSheet.hairlineWidth },
  dividerLabel: { textAlign: 'center' },
  joinRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.md },
  joinInput: { flex: 1 },
  inviteCode: { letterSpacing: 3 },
  blockGap: { marginTop: spacing.md },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm },
  toggleLabel: { flex: 1 },
});
