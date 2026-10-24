import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';

import { bg } from '@/shared/i18n/strings';
import { radius, spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';

type Props = {
  url?: string;
  loading?: boolean;
  error?: string | null;
  disabled?: boolean;
  usageNote?: string | null;
  onPress: () => void;
};

export function RecipeIllustration({ url, loading, error, disabled, usageNote, onPress }: Props) {
  const { palette } = useAppTheme();
  const [failed, setFailed] = useState(false);

  useEffect(() => setFailed(false), [url]);

  if (url && !failed) {
    return (
      <View style={styles.block}>
        <Image
          source={{ uri: url }}
          style={styles.image}
          resizeMode="cover"
          accessibilityIgnoresInvertColors
          accessible={false}
          onError={() => setFailed(true)}
        />
        <AppText variant="caption">{bg.suggestions.illustrationLabel}</AppText>
      </View>
    );
  }

  if (url) {
    return (
      <View style={styles.block}>
        <AppText variant="caption">{bg.suggestions.illustrationLabel}</AppText>
        <AppText variant="caption" style={{ color: palette.danger }}>
          {bg.suggestions.illustrationFailed}
        </AppText>
      </View>
    );
  }

  return (
    <View style={styles.block}>
      <PrimaryButton
        title={loading ? bg.suggestions.showingIllustration : bg.suggestions.showIllustration}
        variant="secondary"
        iconName="image-outline"
        loading={loading}
        disabled={disabled || loading}
        onPress={onPress}
      />
      {usageNote ? (
        <AppText variant="caption" style={{ color: palette.textMuted }}>
          {usageNote}
        </AppText>
      ) : null}
      {error ? (
        <AppText variant="caption" style={{ color: palette.danger }}>
          {error}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { marginTop: spacing.md, gap: spacing.xs },
  image: {
    width: '100%',
    height: 180,
    borderRadius: radius.xl,
  },
});
