import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { bg } from '@/shared/i18n/strings';
import { cardShadow } from '@/shared/theme/shadows';
import { radius, spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';
import { Input } from '@/shared/ui/Input';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';

type Props = {
  visible: boolean;
  onClose: () => void;
  onConfirm: () => void;
  busy?: boolean;
  error?: string | null;
  appleAccount?: boolean;
  /** Apple could not be asked, so confirming deletes without revoking. */
  appleUnavailable?: boolean;
};

export function DeleteAccountModal({
  visible,
  onClose,
  onConfirm,
  busy,
  error,
  appleAccount,
  appleUnavailable,
}: Props) {
  const { palette, scheme } = useAppTheme();
  const [confirmText, setConfirmText] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setConfirmText('');
      setLocalError(null);
    }
  }, [visible]);

  const matches = confirmText.trim().toUpperCase() === bg.settings.deleteModalConfirmWord;

  const handleClose = () => {
    if (busy) return;
    onClose();
  };

  const handleConfirm = () => {
    if (!matches) {
      setLocalError(bg.settings.deleteModalConfirmMismatch);
      return;
    }
    setLocalError(null);
    onConfirm();
  };

  const shownError = localError ?? error ?? null;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={handleClose}>
      <View style={[styles.overlay, { backgroundColor: palette.scrim }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} />
        <View
          style={[
            styles.card,
            cardShadow(scheme),
            { backgroundColor: palette.card, borderColor: palette.danger },
          ]}
        >
          <ScrollView
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.header}>
              <Ionicons name="warning-outline" size={22} color={palette.danger} />
              <AppText variant="title" style={{ color: palette.danger, flex: 1 }}>
                {bg.settings.deleteModalTitle}
              </AppText>
            </View>

            <AppText variant="body">{bg.settings.deleteModalBody}</AppText>

            <View
              style={[
                styles.warningBox,
                { borderColor: palette.danger, backgroundColor: palette.cream },
              ]}
            >
              <AppText variant="caption" style={{ color: palette.text }}>
                {Platform.OS === 'ios'
                  ? bg.settings.deleteModalSubscriptionWarningIos
                  : bg.settings.deleteModalSubscriptionWarningAndroid}
              </AppText>
            </View>

            {appleUnavailable ? (
              <AppText variant="caption" accessibilityLiveRegion="polite" style={{ color: palette.danger }}>
                {`${bg.settings.deleteAppleUnavailable} ${bg.settings.appleRevokeSteps}`}
              </AppText>
            ) : appleAccount ? (
              <AppText variant="caption">{bg.settings.deleteAppleReauthNote}</AppText>
            ) : null}

            <Input
              label={bg.settings.deleteModalConfirmLabel}
              value={confirmText}
              onChangeText={(text) => {
                setConfirmText(text);
                if (localError) setLocalError(null);
              }}
              placeholder={bg.settings.deleteModalConfirmPlaceholder}
              autoCapitalize="characters"
              autoCorrect={false}
              editable={!busy}
            />

            {shownError ? (
              <AppText variant="caption" style={{ color: palette.danger }}>{shownError}</AppText>
            ) : null}

            <View style={styles.actions}>
              <PrimaryButton
                title={bg.settings.deleteModalCancel}
                variant="secondary"
                onPress={handleClose}
                disabled={busy}
                style={styles.actionBtn}
              />
              <PrimaryButton
                title={
                  busy
                    ? bg.settings.deleteModalDeleting
                    : appleUnavailable
                      ? bg.settings.deleteModalConfirmAnyway
                      : bg.settings.deleteModalConfirm
                }
                variant="primary"
                onPress={handleConfirm}
                loading={busy}
                disabled={busy || !matches}
                style={{ flex: 1, backgroundColor: palette.danger, borderColor: palette.danger }}
              />
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '85%',
    borderRadius: radius.xl,
    borderWidth: 1,
    padding: spacing.lg,
  },
  content: { gap: spacing.md },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  warningBox: {
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: spacing.md,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  actionBtn: { flex: 1 },
});
