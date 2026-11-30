import { Ionicons } from '@expo/vector-icons';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { FamilyStackParamList } from '@/app/navigation/types';
import { useAuthSession } from '@/features/auth/hooks/useAuthSession';
import { useFamilySelectionStore } from '@/features/family/state/familySelectionStore';
import { CombinedRestrictions } from '@/features/family/components/CombinedRestrictions';
import { isInviteCode, normalizeInviteCodeInput } from '@/features/family/inviteCode';
import { useDinnerShare } from '@/features/family/state/useDinnerShare';
import { useHouseholdProfiles } from '@/features/family/state/useHouseholdProfiles';
import { recordFreemiumAction } from '@/shared/ads/interstitialAds';
import { bg } from '@/shared/i18n/strings';
import { isQuotaExceededError } from '@/shared/utils/quotaErrors';
import { spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { showAppDialog } from '@/shared/ui/dialog/showAppDialog';
import { AppText } from '@/shared/ui/AppText';
import { Card } from '@/shared/ui/Card';
import { ErrorBanner } from '@/shared/ui/ErrorBanner';
import { Input } from '@/shared/ui/Input';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';
import { Screen } from '@/shared/ui/Screen';
import { ScreenHeader } from '@/shared/ui/ScreenHeader';
import { SkeletonCard } from '@/shared/ui/Skeleton';
import { useRefresh } from '@/shared/ui/useRefresh';
import { resolveViewState } from '@/shared/utils/viewState';

type Props = NativeStackScreenProps<FamilyStackParamList, 'DinnerShare'>;

export function DinnerShareScreen({ navigation }: Props) {
  const { palette } = useAppTheme();
  const { userId, isLoading: authLoading } = useAuthSession();
  const {
    activeShareId,
    isLoadingActive,
    activeShareError,
    summary,
    summaryError,
    createShare,
    isCreating,
    joinShare,
    isJoining,
    leaveShare,
    endShare,
    isLeavingOrEnding,
    attachProfile,
    detachProfile,
    refetch: refetchShare,
  } = useDinnerShare();
  const {
    profiles: myProfiles,
    error: profilesError,
    refetch: refetchProfiles,
  } = useHouseholdProfiles();
  const { refreshing, onRefresh } = useRefresh(() =>
    Promise.all([refetchShare(), refetchProfiles()]),
  );
  const setActiveShareId = useFamilySelectionStore((s) => s.setActiveShareId);

  const [codeInput, setCodeInput] = useState('');
  const [error, setError] = useState<string | null>(null);

  const openPaywall = () => {
    navigation.getParent()?.getParent()?.navigate('Paywall' as never);
  };

  const handleCreate = () => {
    setError(null);
    void createShare()
      .then(() => void recordFreemiumAction('dinner_share_create'))
      .catch((e: unknown) => {
        const message = e instanceof Error ? e.message : bg.common.error;
        if (isQuotaExceededError(message)) {
          openPaywall();
          return;
        }
        setError(message);
      });
  };

  const handleJoin = () => {
    const normalizedCode = normalizeInviteCodeInput(codeInput);
    if (!isInviteCode(normalizedCode)) {
      setError(bg.family.invalidCode);
      return;
    }
    setError(null);
    void joinShare(normalizedCode)
      .then(() => {
        setCodeInput('');
        void recordFreemiumAction('dinner_share_join');
      })
      .catch((e: unknown) => {
        const message = e instanceof Error ? e.message : bg.family.invalidCode;
        if (message.includes('join_rate_limited')) {
          setError(bg.family.joinRateLimited);
          return;
        }
        if (message.includes('share_full')) {
          setError(bg.family.shareFull);
          return;
        }
        if (isQuotaExceededError(message)) {
          openPaywall();
          return;
        }
        setError(message);
      });
  };

  const handleLeave = (shareId: string) => {
    showAppDialog({
      title: bg.family.leaveConfirmTitle,
      message: bg.family.leaveConfirmBody,
      actions: [
        { label: bg.family.cancel, tone: 'cancel' },
        {
          label: bg.family.leaveShare,
          tone: 'destructive',
          onPress: () => {
            setActiveShareId(null);
            void leaveShare(shareId).catch(() => undefined);
          },
        },
      ],
    });
  };

  const handleEnd = (shareId: string) => {
    showAppDialog({
      title: bg.family.endConfirmTitle,
      message: bg.family.endConfirmBody,
      actions: [
        { label: bg.family.cancel, tone: 'cancel' },
        {
          label: bg.family.endShare,
          tone: 'destructive',
          onPress: () => {
            setActiveShareId(null);
            void endShare(shareId).catch(() => undefined);
          },
        },
      ],
    });
  };

  const useInSuggestions = () => {
    if (!activeShareId) return;
    setActiveShareId(activeShareId);
    navigation.getParent()?.navigate('Suggestions' as never);
  };

  const isHost = summary && userId ? summary.share.hostUserId === userId : false;
  const attachedProfileIds = new Set((summary?.profiles ?? []).map((p) => p.id));
  const queryError = activeShareError ?? summaryError ?? profilesError;
  const shareState = resolveViewState({
    isLoading: isLoadingActive,
    error: activeShareError,
    hasData: Boolean(activeShareId),
  });

  return (
    <Screen scroll keyboard padded edges={['top', 'left', 'right']}>
      <ScreenHeader showBack />

      <View style={styles.content}>
        {!userId && !authLoading ? (
          <Card>
            <AppText style={{ color: palette.danger }}>{bg.family.signIn}</AppText>
          </Card>
        ) : null}

        {error ? (
          <Card>
            <AppText style={{ color: palette.danger }}>{error}</AppText>
          </Card>
        ) : null}
        {queryError ? (
          <ErrorBanner error={queryError} onRetry={onRefresh} retrying={refreshing} />
        ) : null}

        {userId && shareState === 'loading' ? <SkeletonCard /> : null}
        {userId && shareState === 'empty' ? (
          <>
            <Card>
              <AppText variant="subtitle">{bg.family.noActiveShare}</AppText>
              <AppText variant="muted">{bg.family.createOrJoin}</AppText>
              <PrimaryButton
                title={isCreating ? bg.family.creating : bg.family.createShare}
                variant="primary"
                loading={isCreating}
                onPress={handleCreate}
                style={{ marginTop: spacing.md }}
              />
            </Card>

            <Card>
              <AppText variant="subtitle">{bg.family.joinShare}</AppText>
              <Input
                placeholder={bg.family.inviteCodePlaceholder}
                value={codeInput}
                onChangeText={(v) => setCodeInput(normalizeInviteCodeInput(v))}
                autoCapitalize="characters"
                autoCorrect={false}
                maxLength={8}
                style={{ marginTop: spacing.sm }}
              />
              <PrimaryButton
                title={isJoining ? bg.family.joining : bg.family.join}
                variant="brass"
                loading={isJoining}
                disabled={!isInviteCode(codeInput)}
                onPress={handleJoin}
                style={{ marginTop: spacing.md }}
              />
            </Card>
          </>
        ) : null}

        {activeShareId && !summary && !summaryError ? <SkeletonCard /> : null}

        {summary ? (
          <>
            <Card>
              <AppText variant="subtitle">{bg.family.activeShareTitle}</AppText>
              {isHost ? (
                <View style={styles.codeRow}>
                  <AppText variant="label">{bg.family.inviteCodeLabel}:</AppText>
                  <AppText variant="title" style={{ letterSpacing: 3 }}>
                    {summary.share.inviteCode}
                  </AppText>
                </View>
              ) : null}
              {isHost ? <AppText variant="caption">{bg.family.shareCodeHint}</AppText> : null}
            </Card>

            <Card>
              <AppText variant="subtitle">{bg.family.membersTitle}</AppText>
              {summary.members.map((m) => (
                <View key={m.userId} style={styles.memberRow}>
                  <Ionicons name="person-circle-outline" size={20} color={palette.textMuted} />
                  <AppText variant="muted" style={{ flex: 1 }}>
                    {m.displayName ?? bg.family.unnamedMember} ({m.userId === summary.share.hostUserId ? bg.family.hostLabel : bg.family.guestLabel})
                  </AppText>
                </View>
              ))}
            </Card>

            <Card>
              <CombinedRestrictions merged={summary.merged} />
            </Card>

            {myProfiles.length > 0 ? (
              <Card>
                <AppText variant="subtitle">{bg.family.includeProfiles}</AppText>
                <View style={{ marginTop: spacing.sm, gap: spacing.sm }}>
                  {myProfiles.map((profile) => {
                    const included = attachedProfileIds.has(profile.id);
                    return (
                      <View key={profile.id} style={styles.profileToggleRow}>
                        <AppText variant="muted" style={{ flex: 1 }}>
                          {profile.displayName}
                        </AppText>
                        <PrimaryButton
                          title={included ? '✓' : '+'}
                          variant={included ? 'primary' : 'ghost'}
                          compact
                          onPress={() => {
                            setError(null);
                            const action = included
                              ? detachProfile(summary.share.id, profile.id)
                              : attachProfile(summary.share.id, profile.id);
                            void action.catch((cause: unknown) => {
                              setError(cause instanceof Error ? cause.message : bg.common.error);
                            });
                          }}
                        />
                      </View>
                    );
                  })}
                </View>
              </Card>
            ) : null}

            {isHost ? (
              <PrimaryButton title={bg.family.goToSuggestions} variant="brass" onPress={useInSuggestions} />
            ) : null}

            {isHost ? (
              <PrimaryButton
                title={bg.family.endShare}
                variant="secondary"
                disabled={isLeavingOrEnding}
                style={{ borderWidth: 1, borderColor: palette.textMuted }}
                onPress={() => handleEnd(summary.share.id)}
              />
            ) : (
              <PrimaryButton
                title={bg.family.leaveShare}
                variant="secondary"
                disabled={isLeavingOrEnding}
                style={{ borderWidth: 1, borderColor: palette.textMuted }}
                onPress={() => handleLeave(summary.share.id)}
              />
            )}
          </>
        ) : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { marginTop: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxxl },
  codeRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm },
  profileToggleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});
