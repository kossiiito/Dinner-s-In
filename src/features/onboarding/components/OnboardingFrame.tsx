import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { bg } from '@/shared/i18n/strings';
import { spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';
import { ProgressBar } from '@/shared/ui/ProgressBar';

const TOTAL_STEPS = 5;
const EXTRA_TOP_INSET = Platform.OS === 'ios' ? 0 : spacing.xxxl;

type Props = {
  step: number;
  onBack?: () => void;
  children: React.ReactNode;
  ctaTitle: string;
  onContinue: () => void;
  ctaDisabled?: boolean;
  footerNote?: string;
  avoidKeyboard?: boolean;
};

export function OnboardingFrame({
  step,
  onBack,
  children,
  ctaTitle,
  onContinue,
  ctaDisabled,
  footerNote,
  avoidKeyboard,
}: Props) {
  const { palette } = useAppTheme();
  const insets = useSafeAreaInsets();
  const tightTop = step > 1;

  const body = (
    <View style={[styles.flex, { paddingTop: tightTop ? spacing.sm : insets.top + EXTRA_TOP_INSET }]}>
      <View style={[styles.header, tightTop ? styles.headerTight : null]}>
        <ProgressBar step={step} total={TOTAL_STEPS} />
        <View style={styles.stepRow}>
          {onBack ? (
            <Pressable
              onPress={onBack}
              accessibilityRole="button"
              accessibilityLabel={bg.onboarding.back}
              hitSlop={spacing.sm}
              style={styles.back}
            >
              <Ionicons name="chevron-back" size={22} color={palette.text} />
            </Pressable>
          ) : null}
          <AppText variant="caption">
            {bg.onboarding.step} {step}/{TOTAL_STEPS}
          </AppText>
        </View>
      </View>

      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {children}
      </ScrollView>

      <View
        style={[
          styles.footer,
          {
            borderTopColor: palette.border,
            paddingBottom: Math.max(insets.bottom, spacing.lg),
          },
        ]}
      >
        <PrimaryButton title={ctaTitle} variant="brass" onPress={onContinue} disabled={ctaDisabled} />
        {footerNote ? (
          <AppText variant="caption" style={styles.note}>
            {footerNote}
          </AppText>
        ) : null}
      </View>
    </View>
  );

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: palette.background }]} edges={['left', 'right']}>
      {avoidKeyboard ? (
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          {body}
        </KeyboardAvoidingView>
      ) : (
        body
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    gap: spacing.sm,
  },
  headerTight: { paddingTop: 0 },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  back: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: -spacing.sm,
  },
  scroll: {
    flexGrow: 1,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.lg,
    gap: spacing.lg,
  },
  footer: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: spacing.sm,
  },
  note: { textAlign: 'center' },
});
