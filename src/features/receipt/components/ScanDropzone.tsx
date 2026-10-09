import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { bg } from '@/shared/i18n/strings';
import { subtleShadow } from '@/shared/theme/shadows';
import { radius, spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';

type Props = {
  onTakePhoto: () => void;
};

export function ScanDropzone({ onTakePhoto }: Props) {
  const { palette, scheme } = useAppTheme();

  return (
    <View
      style={[
        styles.zone,
        subtleShadow(scheme),
        { backgroundColor: palette.card, borderColor: palette.border },
      ]}
    >
      <View style={[styles.iconWrap, { backgroundColor: palette.primaryMuted }]}>
        <Ionicons name="scan-outline" size={32} color={palette.primary} />
      </View>
      <PrimaryButton
        title={bg.receipt.takePhoto}
        iconName="camera-outline"
        onPress={onTakePhoto}
        style={styles.photoButton}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  zone: {
    minHeight: 240,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: radius.lg,
    padding: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.lg,
  },
  iconWrap: {
    width: 64,
    height: 64,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoButton: {
    alignSelf: 'stretch',
    minHeight: 48,
    borderRadius: radius.lg,
  },
});
