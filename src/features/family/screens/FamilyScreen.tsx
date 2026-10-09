import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import type { FamilyStackParamList } from '@/app/navigation/types';
import { useAuthSession } from '@/features/auth/hooks/useAuthSession';
import { useDinnerShare } from '@/features/family/state/useDinnerShare';
import { useFamilySelectionStore } from '@/features/family/state/familySelectionStore';
import { useProfileAvatarStore } from '@/features/family/state/profileAvatarStore';
import { useHouseholdProfiles } from '@/features/family/state/useHouseholdProfiles';
import type { MemberProfileInput, MemberProfileKind } from '@/features/family/types';
import { AvatarPicker, ProfileAvatar } from '@/features/family/components/ProfileAvatar';
import type { ProfileAvatarId } from '@/features/family/avatarOptions';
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
import { Chip } from '@/shared/ui/Chip';
import { Input } from '@/shared/ui/Input';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';
import { Screen } from '@/shared/ui/Screen';
import { useFloatingTabBarInset } from '@/shared/ui/useFloatingTabBarInset';

type Props = NativeStackScreenProps<FamilyStackParamList, 'FamilyHub'>;
type FormState = {
  displayName: string;
  kind: MemberProfileKind;
  ageYears: string;
  allergies: string;
  dislikes: string;
  likes: string;
  notes: string;
  avatarId?: ProfileAvatarId;
};

const emptyForm: FormState = { displayName: '', kind: 'child', ageYears: '', allergies: '', dislikes: '', likes: '', notes: '', avatarId: 'sun' };
const kindOptions: { value: MemberProfileKind; label: string }[] = [
  { value: 'child', label: bg.family.kindChild },
  { value: 'baby', label: bg.family.kindBaby },
  { value: 'adult_guest', label: bg.family.kindAdultGuest },
];

const tags = (value: string) => Array.from(new Set(value.split(',').map((item) => item.trim()).filter(Boolean)));
const errorMessage = (cause: unknown, fallback: string = bg.common.error) => cause instanceof Error ? cause.message : fallback;
const kindLabel = (kind: MemberProfileKind) => kind === 'adult_guest' ? bg.family.kindAdultGuest : kind === 'baby' ? bg.family.kindBaby : bg.family.kindChild;

export function FamilyScreen({ navigation }: Props) {
  const { palette } = useAppTheme();
  const tabInset = useFloatingTabBarInset();
  const { userId } = useAuthSession();
  const profilesQuery = useHouseholdProfiles();
  const activeProfileIds = useFamilySelectionStore((state) => state.activeProfileIds);
  const avatarSelections = useProfileAvatarStore((state) => state.avatars);
  const setAvatar = useProfileAvatarStore((state) => state.setAvatar);
  const toggleProfile = useFamilySelectionStore((state) => state.toggleProfile);
  const clearProfile = useFamilySelectionStore((state) => state.clearProfile);
  const setActiveShareId = useFamilySelectionStore((state) => state.setActiveShareId);
  const share = useDinnerShare();
  const [isPremium, setIsPremium] = useState(false);
  const [checkingPlan, setCheckingPlan] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void getBillingService().getPlanTier().then((tier) => setIsPremium(tier === 'premium')).finally(() => setCheckingPlan(false));
  }, []);

  const openPaywall = () => navigation.getParent()?.getParent()?.navigate('Paywall' as never);
  const setField = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((current) => ({ ...current, [key]: value }));
  const closeForm = () => { setShowForm(false); setEditingId(null); setForm(emptyForm); };
  const startCreate = () => {
    if (checkingPlan) return;
    if (!isPremium && profilesQuery.profiles.length >= PLAN_LIMITS.free.familyProfiles) { openPaywall(); return; }
    setEditingId(null); setForm(emptyForm); setShowForm(true);
  };
  const submitProfile = () => {
    if (!form.displayName.trim()) { showAppDialog({ title: bg.family.nameRequired }); return; }
    const input: MemberProfileInput = {
      displayName: form.displayName.trim(), kind: form.kind, ageYears: form.ageYears.trim() ? Number(form.ageYears.replace(',', '.')) : null,
      allergies: tags(form.allergies), dislikes: tags(form.dislikes), likes: tags(form.likes), notes: form.notes.trim() || null,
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
    const normalizedCode = code.replace(/\D/g, '').slice(0, 6);
    if (!/^\d{6}$/.test(normalizedCode)) {
      setError(bg.family.invalidCode);
      return;
    }
    setError(null);
    void share.joinShare(normalizedCode).then(() => { setCode(''); void recordFreemiumAction('dinner_share_join'); }).catch((cause: unknown) => {
      const message = errorMessage(cause, bg.family.invalidCode);
      if (isQuotaExceededError(message)) openPaywall(); else setError(message);
    });
  };
  const openProfileActions = (profile: (typeof profilesQuery.profiles)[number]) => {
    const edit = () => {
      if (!isPremium) { openPaywall(); return; }
      setEditingId(profile.id);
      setForm({ displayName: profile.displayName, kind: profile.kind === 'self' ? 'child' : profile.kind, ageYears: profile.ageYears == null ? '' : String(profile.ageYears), allergies: profile.allergies.join(', '), dislikes: profile.dislikes.join(', '), likes: profile.likes.join(', '), notes: profile.notes ?? '', avatarId: avatarSelections[profile.id] ?? 'sun' });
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
  const codeReady = /^\d{6}$/.test(code);

  return (
    <Screen padded edges={['top', 'left', 'right']}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: tabInset }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {!userId ? <Card><AppText style={{ color: palette.danger }}>{bg.family.signIn}</AppText></Card> : null}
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
        <Card>
          {showForm ? <View style={styles.form}>
            <Input label={bg.family.name} placeholder={bg.family.namePlaceholder} value={form.displayName} onChangeText={(value) => setField('displayName', value)} />
            <AvatarPicker value={form.avatarId} onChange={(avatarId) => setField('avatarId', avatarId)} />
            <AppText variant="label">{bg.family.kind}</AppText>
            <View style={styles.chips}>{kindOptions.map((option) => <Chip key={option.value} label={option.label} selected={form.kind === option.value} onPress={() => setField('kind', option.value)} />)}</View>
            <Input label={bg.family.ageYears} placeholder={bg.family.agePlaceholder} value={form.ageYears} onChangeText={(value) => setField('ageYears', value)} keyboardType="decimal-pad" />
            <Input label={bg.family.allergies} placeholder={bg.family.allergiesPlaceholder} value={form.allergies} onChangeText={(value) => setField('allergies', value)} />
            <Input label={bg.family.dislikes} placeholder={bg.family.dislikesPlaceholder} value={form.dislikes} onChangeText={(value) => setField('dislikes', value)} />
            <Input label={bg.family.likes} placeholder={bg.family.likesPlaceholder} value={form.likes} onChangeText={(value) => setField('likes', value)} />
            <Input label={bg.family.notes} placeholder={bg.family.notesPlaceholder} value={form.notes} onChangeText={(value) => setField('notes', value)} multiline />
            <PrimaryButton title={profilesQuery.isSaving ? bg.family.saving : bg.family.save} loading={profilesQuery.isSaving} onPress={submitProfile} />
            <PrimaryButton title={bg.family.cancel} variant="secondary" onPress={closeForm} />
          </View> : null}
          {profilesQuery.isLoading ? <AppText variant="muted">{bg.common.loading}</AppText> : null}
          {!showForm && !profilesQuery.isLoading && profilesQuery.profiles.length === 0 ? (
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
                        <AppText variant="caption" style={{ color: palette.primary }}>{bg.family.selectedProfile}</AppText>
                      </View>
                    ) : null}
                    {profile.allergies.length > 0 ? <AppText variant="muted">{bg.family.allergies}: {profile.allergies.join(', ')}</AppText> : null}
                  </Pressable>
                  <Pressable onPress={() => openProfileActions(profile)} hitSlop={8} style={styles.moreButton} accessibilityRole="button" accessibilityLabel={`${bg.family.profileActions}: ${profile.displayName}`} accessibilityHint="Opens edit and delete actions">
                    <Ionicons name="ellipsis-horizontal" size={22} color={palette.text} />
                  </Pressable>
                </View>
              </View>
            );
          })}
        </Card>
        <View style={styles.sectionHeading}>
          <AppText variant="subtitle" style={styles.sectionTitle}>{bg.family.shareTitle}</AppText>
        </View>
        {error ? <Card><AppText style={{ color: palette.danger }}>{error}</AppText></Card> : null}
        {share.activeShareError || share.summaryError ? (
          <Card>
            <AppText style={{ color: palette.danger }}>
              {(share.activeShareError ?? share.summaryError) instanceof Error
                ? (share.activeShareError ?? share.summaryError)?.message
                : bg.common.error}
            </AppText>
          </Card>
        ) : null}
        {userId && !share.isLoadingActive && !share.activeShareId ? (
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
                  onChangeText={(value) => setCode(value.replace(/\D/g, '').slice(0, 6))}
                  autoCapitalize="characters"
                  keyboardType="number-pad"
                  maxLength={6}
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
        {share.activeShareId && (share.isLoadingSummary || !share.summary) ? <Card><AppText variant="muted">{bg.common.loading}</AppText></Card> : null}
        {share.summary ? <Card>
          <AppText variant="subtitle">{bg.family.activeShareTitle}</AppText><AppText variant="title" style={styles.inviteCode}>{share.summary.share.inviteCode}</AppText><AppText variant="caption">{bg.family.shareCodeHint}</AppText>
          <AppText variant="subtitle" style={styles.blockGap}>{bg.family.membersTitle}</AppText>
          {share.summary.members.map((member) => <AppText key={member.userId} variant="muted">{member.email ?? member.userId.slice(0, 8)}{member.userId === share.summary?.share.hostUserId ? ` (${bg.family.hostLabel})` : ''}</AppText>)}
          <AppText variant="subtitle" style={styles.blockGap}>{bg.family.combinedTitle}</AppText><AppText variant="label">{bg.family.combinedAllergens}</AppText><AppText variant="muted">{share.summary.merged.allergens.join(', ') || bg.family.noneNoted}</AppText><AppText variant="label">{bg.family.combinedDiet}</AppText><AppText variant="muted">{share.summary.merged.dietTags.join(', ') || bg.family.noneNoted}</AppText><AppText variant="label">{bg.family.combinedDislikes}</AppText><AppText variant="muted">{share.summary.merged.dislikes.join(', ') || bg.family.noneNoted}</AppText><AppText variant="label">{bg.family.combinedLikes}</AppText><AppText variant="muted">{share.summary.merged.likes.join(', ') || bg.family.noneNoted}</AppText>
          {profilesQuery.profiles.length > 0 ? <View style={styles.blockGap}><AppText variant="subtitle">{bg.family.includeProfiles}</AppText>{profilesQuery.profiles.map((profile) => <View key={profile.id} style={styles.toggle}><AppText variant="muted" style={styles.toggleLabel}>{profile.displayName}</AppText><PrimaryButton title={attached.has(profile.id) ? '✓' : '+'} compact variant={attached.has(profile.id) ? 'secondary' : 'ghost'} onPress={() => void (attached.has(profile.id) ? share.detachProfile(share.summary!.share.id, profile.id) : share.attachProfile(share.summary!.share.id, profile.id))} /></View>)}</View> : null}
          <PrimaryButton title={bg.family.goToSuggestions} onPress={() => navigation.getParent()?.navigate('Suggestions' as never)} style={styles.blockGap} />
          <PrimaryButton title={bg.family.leaveShare} variant="secondary" disabled={share.isLeavingOrEnding} style={{ borderWidth: 1, borderColor: palette.textMuted, marginTop: spacing.md }} onPress={() => showAppDialog({
            title: bg.family.leaveConfirmTitle,
            message: bg.family.leaveConfirmBody,
            actions: [
              { label: bg.family.cancel, tone: 'cancel' },
              { label: bg.family.leaveShare, tone: 'destructive', onPress: () => { setActiveShareId(null); void share.leaveShare(share.summary!.share.id); } },
            ],
          })} />
          {isHost ? <PrimaryButton title={bg.family.endShare} variant="secondary" disabled={share.isLeavingOrEnding} style={{ borderWidth: 1, borderColor: palette.textMuted, marginTop: spacing.md }} onPress={() => showAppDialog({
            title: bg.family.endConfirmTitle,
            message: bg.family.endConfirmBody,
            actions: [
              { label: bg.family.cancel, tone: 'cancel' },
              { label: bg.family.endShare, tone: 'destructive', onPress: () => { setActiveShareId(null); void share.endShare(share.summary!.share.id); } },
            ],
          })} /> : null}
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
  form: { gap: spacing.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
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
