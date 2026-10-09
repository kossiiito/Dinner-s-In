import { Ionicons } from '@expo/vector-icons';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { FamilyStackParamList } from '@/app/navigation/types';
import { useAuthSession } from '@/features/auth/hooks/useAuthSession';
import { useFamilySelectionStore } from '@/features/family/state/familySelectionStore';
import { useDinnerShare } from '@/features/family/state/useDinnerShare';
import { useHouseholdProfiles } from '@/features/family/state/useHouseholdProfiles';
import { recordFreemiumAction } from '@/shared/ads/interstitialAds';
import { bg } from '@/shared/i18n/strings';
import { isQuotaExceededError } from '@/shared/utils/quotaErrors';
import { spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { showAppDialog } from '@/shared/ui/dialog/showAppDialog';
import { AppText } from '@/shared/ui/AppText';
import { Badge } from '@/shared/ui/Badge';
import { Card } from '@/shared/ui/Card';
import { Input } from '@/shared/ui/Input';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';
import { Screen } from '@/shared/ui/Screen';
import { ScreenHeader } from '@/shared/ui/ScreenHeader';

type Props = NativeStackScreenProps<FamilyStackParamList, 'DinnerShare'>;

function TagList({ items, empty }: { items: string[]; empty: string }) {
  if (items.length === 0) {
    return <AppText variant="muted">{empty}</AppText>;
  }
  return (
    <View style={styles.badgeRow}>
      {items.map((item) => (
        <Badge key={item} label={item} variant="warning" />
      ))}
    </View>
  );
}

export function DinnerShareScreen({ navigation }: Props) {
  const { palette } = useAppTheme();
  const { userId } = useAuthSession();
  const {
    activeShareId,
    isLoadingActive,
    activeShareError,
    summary,
    isLoadingSummary,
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
  } = useDinnerShare();
  const { profiles: myProfiles } = useHouseholdProfiles();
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
    const normalizedCode = codeInput.replace(/\D/g, '').slice(0, 6);
    if (!/^\d{6}$/.test(normalizedCode)) {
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
  const queryError = activeShareError ?? summaryError;

  return (
    <Screen scroll padded edges={['top', 'left', 'right']}>
      <ScreenHeader showBack />

      <View style={styles.content}>
        {!userId ? (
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
          <Card>
            <AppText style={{ color: palette.danger }}>
              {queryError instanceof Error ? queryError.message : bg.common.error}
            </AppText>
          </Card>
        ) : null}

        {userId && !isLoadingActive && !activeShareId ? (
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
                onChangeText={(v) => setCodeInput(v.replace(/\D/g, '').slice(0, 6))}
                autoCapitalize="characters"
                keyboardType="number-pad"
                maxLength={6}
                style={{ marginTop: spacing.sm }}
              />
              <PrimaryButton
                title={isJoining ? bg.family.joining : bg.family.join}
                variant="brass"
                loading={isJoining}
                disabled={!/^\d{6}$/.test(codeInput)}
                onPress={handleJoin}
                style={{ marginTop: spacing.md }}
              />
            </Card>
          </>
        ) : null}

        {activeShareId && (isLoadingSummary || !summary) ? (
          <Card>
            <AppText variant="muted">{bg.common.loading}</AppText>
          </Card>
        ) : null}

        {summary ? (
          <>
            <Card>
              <AppText variant="subtitle">{bg.family.activeShareTitle}</AppText>
              <View style={styles.codeRow}>
                <AppText variant="label">{bg.family.inviteCodeLabel}:</AppText>
                <AppText variant="title" style={{ letterSpacing: 3 }}>
                  {summary.share.inviteCode}
                </AppText>
              </View>
              <AppText variant="caption">{bg.family.shareCodeHint}</AppText>
            </Card>

            <Card>
              <AppText variant="subtitle">{bg.family.membersTitle}</AppText>
              {summary.members.map((m) => (
                <View key={m.userId} style={styles.memberRow}>
                  <Ionicons name="person-circle-outline" size={20} color={palette.textMuted} />
                  <AppText variant="muted" style={{ flex: 1 }}>
                    {m.email ?? m.userId.slice(0, 8)}
                    {m.userId === summary.share.hostUserId ? ` (${bg.family.hostLabel})` : ''}
                  </AppText>
                </View>
              ))}
            </Card>

            <Card>
              <AppText variant="subtitle">{bg.family.combinedTitle}</AppText>
              <View style={{ marginTop: spacing.sm, gap: spacing.sm }}>
                <View>
                  <AppText variant="label">{bg.family.combinedAllergens}</AppText>
                  <TagList items={summary.merged.allergens} empty={bg.family.noneNoted} />
                </View>
                <View>
                  <AppText variant="label">{bg.family.combinedDiet}</AppText>
                  <TagList items={summary.merged.dietTags} empty={bg.family.noneNoted} />
                </View>
                <View>
                  <AppText variant="label">{bg.family.combinedDislikes}</AppText>
                  <TagList items={summary.merged.dislikes} empty={bg.family.noneNoted} />
                </View>
                <View>
                  <AppText variant="label">{bg.family.combinedLikes}</AppText>
                  <TagList items={summary.merged.likes} empty={bg.family.noneNoted} />
                </View>
              </View>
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
                          onPress={() =>
                            void (included
                              ? detachProfile(summary.share.id, profile.id)
                              : attachProfile(summary.share.id, profile.id))
                          }
                        />
                      </View>
                    );
                  })}
                </View>
              </Card>
            ) : null}

            <PrimaryButton title={bg.family.goToSuggestions} variant="brass" onPress={useInSuggestions} />

            <PrimaryButton
              title={bg.family.leaveShare}
              variant="secondary"
              disabled={isLeavingOrEnding}
              style={{ borderWidth: 1, borderColor: palette.textMuted }}
              onPress={() => handleLeave(summary.share.id)}
            />
            {isHost ? (
              <PrimaryButton
                title={bg.family.endShare}
                variant="secondary"
                disabled={isLeavingOrEnding}
                style={{ borderWidth: 1, borderColor: palette.textMuted }}
                onPress={() => handleEnd(summary.share.id)}
              />
            ) : null}
          </>
        ) : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { marginTop: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxxl },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.xs },
  codeRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm },
  profileToggleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});
