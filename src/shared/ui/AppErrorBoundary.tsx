import React from 'react';
import { Pressable, StyleSheet, Text, useColorScheme, View } from 'react-native';

import { bg } from '@/shared/i18n/strings';
import { reportRenderError } from '@/shared/monitoring/sentry';
import { palettes } from '@/shared/theme/colors';
import { radius, spacing } from '@/shared/theme/spacing';
import { typography } from '@/shared/theme/typography';

/**
 * The boundary sits above ThemeProvider, so the fallback cannot use
 * useAppTheme, AppText or PrimaryButton: if the theme provider or its settings
 * store is what threw, they would throw again. It reads the system scheme
 * directly and uses only system-font typography tokens, because custom fonts
 * may not be loaded yet either.
 */
function ErrorFallback({ onRetry }: { onRetry: () => void }) {
  const palette = palettes[useColorScheme() === 'dark' ? 'dark' : 'light'];

  return (
    <View style={[styles.container, { backgroundColor: palette.background }]}>
      <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>
        {bg.errorBoundary.title}
      </Text>
      <Text style={[styles.body, { color: palette.textMuted }]}>{bg.errorBoundary.body}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={bg.errorBoundary.retry}
        onPress={onRetry}
        style={({ pressed }) => [styles.button, { backgroundColor: palette.primary, opacity: pressed ? 0.85 : 1 }]}
      >
        <Text style={[styles.buttonLabel, { color: palette.primaryContrast }]}>{bg.errorBoundary.retry}</Text>
      </Pressable>
    </View>
  );
}

type Props = { children: React.ReactNode };
type State = { hasError: boolean };

export class AppErrorBoundary extends React.Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  // Reported here rather than in getDerivedStateFromError, which React may
  // call more than once for the same error.
  componentDidCatch(error: Error): void {
    reportRenderError(error);
  }

  // The failed subtree was unmounted when the fallback rendered, so clearing
  // the flag mounts it fresh.
  private handleRetry = (): void => {
    this.setState({ hasError: false });
  };

  render(): React.ReactNode {
    if (this.state.hasError) return <ErrorFallback onRetry={this.handleRetry} />;
    return this.props.children;
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    padding: spacing.xxl,
  },
  title: {
    ...typography.cardTitle,
    textAlign: 'center',
  },
  body: {
    ...typography.body,
    textAlign: 'center',
  },
  button: {
    marginTop: spacing.sm,
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: spacing.xxl,
    borderRadius: radius.pill,
  },
  buttonLabel: {
    ...typography.button,
  },
});
