import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { bg } from '@/shared/i18n/strings';
import { spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';
import { Card } from '@/shared/ui/Card';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';
import { isOfflineError } from '@/shared/utils/viewState';

type Props = {
  /** Only used to tell offline apart; the raw message is never shown. */
  error: unknown;
  onRetry: () => void;
  retrying?: boolean;
};

export function ErrorBanner({ error, onRetry, retrying = false }: Props) {
  const { palette } = useAppTheme();
  const offline = isOfflineError(error);

  return (
    <Card>
      <View style={styles.row} accessibilityRole="alert" accessible>
        <Ionicons
          name={offline ? 'cloud-offline-outline' : 'alert-circle-outline'}
          size={24}
          color={palette.danger}
        />
        <View style={styles.text}>
          <AppText variant="subtitle">
            {offline ? bg.common.offlineTitle : bg.common.loadErrorTitle}
          </AppText>
          <AppText variant="muted">
            {offline ? bg.common.offlineBody : bg.common.loadErrorBody}
          </AppText>
        </View>
      </View>
      <PrimaryButton
        title={bg.common.retry}
        variant="secondary"
        loading={retrying}
        disabled={retrying}
        onPress={onRetry}
        style={styles.retry}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  text: { flex: 1, gap: spacing.xs },
  retry: { marginTop: spacing.md },
});
