import React from 'react';
import { StyleSheet, View } from 'react-native';

import { bg } from '@/shared/i18n/strings';
import { spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';

type Props = {
  onChooseGallery: () => void;
  onUploadDocument: () => void;
};

export function UploadActions({ onChooseGallery, onUploadDocument }: Props) {
  const { palette } = useAppTheme();
  const outline = { borderWidth: 1, borderColor: palette.textMuted };

  return (
    <View style={styles.stack}>
      <PrimaryButton
        title={bg.receipt.uploadPhoto}
        variant="secondary"
        iconName="images-outline"
        onPress={onChooseGallery}
        style={outline}
      />
      <PrimaryButton
        title={bg.receipt.uploadFile}
        variant="secondary"
        iconName="document-text-outline"
        onPress={onUploadDocument}
        style={outline}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: spacing.md },
});
