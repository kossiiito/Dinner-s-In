import { Ionicons } from '@expo/vector-icons';
import React, { useRef, useState } from 'react';
import { KeyboardAvoidingView, Linking, Platform, Pressable, StyleSheet, TextInput, View, ViewStyle } from 'react-native';

import { MIN_PASSWORD_LENGTH, useAuthActions } from '@/features/auth/hooks/useAuthActions';
import { useAuthSession } from '@/features/auth/hooks/useAuthSession';
import { bg } from '@/shared/i18n/strings';
import { env } from '@/shared/api/env';
import { radius, spacing } from '@/shared/theme/spacing';
import { typography } from '@/shared/theme/typography';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';
import { Screen } from '@/shared/ui/Screen';

type Step = 'providers' | 'forgot' | 'reset';
type PasswordMode = 'login' | 'register';
type TextInputRef = React.ComponentRef<typeof TextInput>;

const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LINK_HIT_SLOP = { top: 14, bottom: 14, left: 12, right: 12 };

function isValidEmail(value: string): boolean {
  return EMAIL_SHAPE.test(value.trim());
}

function openHttps(url: string) {
  if (url.startsWith('https://')) void Linking.openURL(url);
}

export function AuthScreen() {
  const { palette, scheme } = useAppTheme();
  const {
    signInWithGoogle,
    signInWithApple,
    signInWithFacebook,
    signInWithPassword,
    signUpWithPassword,
    requestPasswordReset,
    updatePassword,
  } = useAuthActions();
  const { isPasswordRecovery, finishPasswordRecovery } = useAuthSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [step, setStep] = useState<Step>('providers');
  const [passwordMode, setPasswordMode] = useState<PasswordMode>('login');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const busyRef = useRef(false);
  const passwordRef = useRef<TextInputRef>(null);
  const confirmPasswordRef = useRef<TextInputRef>(null);

  React.useEffect(() => {
    if (isPasswordRecovery) setStep('reset');
  }, [isPasswordRecovery]);

  const run = async (fn: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : bg.common.error);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const submitPassword = () =>
    void run(async () => {
      if (!email.trim()) throw new Error(bg.auth.enterEmail);
      if (!isValidEmail(email)) throw new Error(bg.auth.invalidEmail);
      if (password.length < MIN_PASSWORD_LENGTH) throw new Error(bg.auth.passwordMin);
      if (passwordMode === 'register') {
        if (password !== confirmPassword) throw new Error(bg.auth.passwordMismatch);
        const result = await signUpWithPassword(email, password);
        if (result === 'confirm') setNotice(bg.auth.confirmEmail);
        return;
      }
      await signInWithPassword(email, password);
    });

  const isRegister = passwordMode === 'register';
  const submitReset = () =>
    void run(async () => {
      if (password.length < MIN_PASSWORD_LENGTH) throw new Error(bg.auth.passwordMin);
      if (password !== confirmPassword) throw new Error(bg.auth.passwordMismatch);
      await updatePassword(password);
      finishPasswordRecovery();
    });

  const requestReset = () =>
    void run(async () => {
      if (!email.trim()) throw new Error(bg.auth.enterEmail);
      if (!isValidEmail(email)) throw new Error(bg.auth.invalidEmail);
      await requestPasswordReset(email);
      setStep('forgot');
      setNotice(bg.auth.resetEmailSent);
    });

  const switchMode = (mode: PasswordMode) => {
    if (busy || mode === passwordMode) return;
    setPasswordMode(mode);
    setError(null);
    setNotice(null);
    setConfirmPassword('');
  };

  const status = (
    <AuthStatus error={error} notice={notice} dangerColor={palette.danger} successColor={palette.success} />
  );

  return (
    <Screen scroll padded edges={['top', 'left', 'right', 'bottom']}>
      <KeyboardAvoidingView style={styles.keyboard} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.pad}>
          <View style={styles.header}>
            <AppText variant="title" style={styles.title}>
              {isRegister ? bg.auth.createAccount : bg.auth.welcome}
            </AppText>
          </View>

          {step === 'providers' ? (
            <View style={styles.form}>
              <View
                style={[
                  styles.modeRow,
                  // Dark cream equals the screen background, so the track would vanish; match SegmentedControl.
                  { backgroundColor: scheme === 'dark' ? palette.border : palette.cream },
                  busy && styles.disabled,
                ]}
              >
                <Pressable
                  accessibilityRole="tab"
                  accessibilityState={{ selected: !isRegister, disabled: busy }}
                  disabled={busy}
                  onPress={() => switchMode('login')}
                  style={[styles.modeButton, !isRegister && { backgroundColor: palette.surface }]}
                >
                  <AppText variant="label" style={!isRegister ? { color: palette.primary } : undefined}>{bg.auth.modeLogin}</AppText>
                </Pressable>
                <Pressable
                  accessibilityRole="tab"
                  accessibilityState={{ selected: isRegister, disabled: busy }}
                  disabled={busy}
                  onPress={() => switchMode('register')}
                  style={[styles.modeButton, isRegister && { backgroundColor: palette.surface }]}
                >
                  <AppText variant="label" style={isRegister ? { color: palette.primary } : undefined}>{bg.auth.modeRegister}</AppText>
                </Pressable>
              </View>

              <AuthField
                icon="mail-outline"
                placeholder={bg.auth.email}
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                autoCorrect={false}
                spellCheck={false}
                keyboardType="email-address"
                autoComplete="email"
                textContentType="emailAddress"
                returnKeyType="next"
                blurOnSubmit={false}
                onSubmitEditing={() => passwordRef.current?.focus()}
              />
              <View>
                <AuthField
                  ref={passwordRef}
                  icon="lock-closed-outline"
                  placeholder={bg.auth.password}
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                  autoCapitalize="none"
                  autoComplete={isRegister ? 'new-password' : 'password'}
                  textContentType={isRegister ? 'newPassword' : 'password'}
                  returnKeyType={isRegister ? 'next' : 'done'}
                  blurOnSubmit={!isRegister}
                  onSubmitEditing={isRegister ? () => confirmPasswordRef.current?.focus() : submitPassword}
                  fieldStyle={styles.fieldGap}
                />
                {isRegister ? (
                  <AppText variant="caption" style={styles.passwordHint}>{bg.auth.passwordHint}</AppText>
                ) : null}
              </View>
              {isRegister ? (
                <AuthField
                  ref={confirmPasswordRef}
                  icon="lock-closed-outline"
                  placeholder={bg.auth.confirmPassword}
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  secureTextEntry
                  autoCapitalize="none"
                  autoComplete="new-password"
                  textContentType="newPassword"
                  returnKeyType="done"
                  onSubmitEditing={submitPassword}
                  fieldStyle={styles.fieldGap}
                />
              ) : null}

              {status}
              <PrimaryButton
                title={isRegister ? bg.auth.createAccountAction : bg.auth.modeLogin}
                variant="primary"
                loading={busy}
                onPress={submitPassword}
                style={styles.buttonGap}
              />
              {!isRegister ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ disabled: busy }}
                  disabled={busy}
                  hitSlop={LINK_HIT_SLOP}
                  onPress={() => setStep('forgot')}
                  style={busy ? styles.disabled : undefined}
                >
                  <AppText style={[styles.forgot, { color: palette.primary }]}>{bg.auth.forgotPassword}</AppText>
                </Pressable>
              ) : null}

              <View style={styles.divider}>
                <View style={[styles.dividerLine, { backgroundColor: palette.border }]} />
                <AppText variant="caption">{bg.auth.or}</AppText>
                <View style={[styles.dividerLine, { backgroundColor: palette.border }]} />
              </View>

              <View style={styles.socialRow}>
                <SocialButton icon="logo-google" label={bg.auth.continueGoogle} disabled={busy} onPress={() => void run(signInWithGoogle)} />
                {Platform.OS === 'ios' ? (
                  <SocialButton icon="logo-apple" label={bg.auth.continueApple} disabled={busy} onPress={() => void run(signInWithApple)} />
                ) : null}
                <SocialButton icon="logo-facebook" label={bg.auth.continueFacebook} disabled={busy} onPress={() => void run(signInWithFacebook)} />
              </View>

            </View>
          ) : null}

          {step === 'forgot' ? (
            <View style={styles.form}>
              <AppText variant="subtitle">{bg.auth.resetTitle}</AppText>
              <AppText variant="muted">{bg.auth.resetBody}</AppText>
              <AuthField
                icon="mail-outline"
                placeholder={bg.auth.email}
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                autoCorrect={false}
                spellCheck={false}
                keyboardType="email-address"
                autoComplete="email"
                textContentType="emailAddress"
                returnKeyType="done"
                onSubmitEditing={requestReset}
              />
              {status}
              <PrimaryButton title={bg.auth.sendReset} variant="primary" loading={busy} onPress={requestReset} />
              <PrimaryButton title={bg.auth.backToLogin} variant="secondary" onPress={() => setStep('providers')} />
            </View>
          ) : null}

          {step === 'reset' ? (
            <View style={styles.form}>
              <AppText variant="subtitle">{bg.auth.newPasswordTitle}</AppText>
              <AppText variant="muted">{bg.auth.newPasswordBody}</AppText>
              <AuthField
                ref={passwordRef}
                icon="lock-closed-outline"
                placeholder={bg.auth.newPassword}
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                autoCapitalize="none"
                autoComplete="new-password"
                textContentType="newPassword"
                returnKeyType="next"
                blurOnSubmit={false}
                onSubmitEditing={() => confirmPasswordRef.current?.focus()}
              />
              <AuthField
                ref={confirmPasswordRef}
                icon="lock-closed-outline"
                placeholder={bg.auth.confirmNewPassword}
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                secureTextEntry
                autoCapitalize="none"
                autoComplete="new-password"
                textContentType="newPassword"
                returnKeyType="done"
                onSubmitEditing={submitReset}
                fieldStyle={styles.fieldGap}
              />
              {status}
              <PrimaryButton title={bg.auth.updatePassword} variant="primary" loading={busy} onPress={submitReset} />
            </View>
          ) : null}

          <View style={styles.legal}>
            <AppText variant="caption" style={styles.legalText}>{bg.auth.legalLead}</AppText>
            <View style={styles.legalRow}>
              <Pressable accessibilityRole="link" hitSlop={LINK_HIT_SLOP} onPress={() => openHttps(env.termsUrl)}>
                <AppText variant="caption" style={[styles.legalLink, { color: palette.text }]}>{bg.auth.terms}</AppText>
              </Pressable>
              <AppText variant="caption" style={styles.legalText}>{` ${bg.auth.legalAnd} `}</AppText>
              <Pressable accessibilityRole="link" hitSlop={LINK_HIT_SLOP} onPress={() => openHttps(env.privacyUrl)}>
                <AppText variant="caption" style={[styles.legalLink, { color: palette.text }]}>{bg.auth.privacy}</AppText>
              </Pressable>
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

function AuthStatus({
  error,
  notice,
  dangerColor,
  successColor,
}: {
  error: string | null;
  notice: string | null;
  dangerColor: string;
  successColor: string;
}) {
  if (!error && !notice) return null;
  return (
    <View accessibilityLiveRegion="polite">
      {error ? <AppText style={[styles.message, { color: dangerColor }]}>{error}</AppText> : null}
      {notice ? <AppText style={[styles.message, { color: successColor }]}>{notice}</AppText> : null}
    </View>
  );
}

type AuthFieldProps = Omit<React.ComponentProps<typeof TextInput>, 'style'> & {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  fieldStyle?: ViewStyle;
};

const AuthField = React.forwardRef<TextInputRef, AuthFieldProps>(function AuthField(
  { icon, fieldStyle, secureTextEntry, ...props },
  ref,
) {
  const { palette } = useAppTheme();
  const [hidden, setHidden] = useState(true);
  const isPassword = Boolean(secureTextEntry);

  return (
    <View style={[styles.field, { backgroundColor: palette.surface, borderColor: palette.border }, fieldStyle]}>
      <Ionicons name={icon} size={18} color={palette.textMuted} />
      <TextInput
        ref={ref}
        {...props}
        secureTextEntry={isPassword && hidden}
        placeholderTextColor={palette.textMuted}
        style={[styles.input, { color: palette.text }]}
      />
      {isPassword ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={hidden ? bg.auth.showPassword : bg.auth.hidePassword}
          onPress={() => setHidden((value) => !value)}
          style={styles.eyeButton}
        >
          <Ionicons name={hidden ? 'eye-outline' : 'eye-off-outline'} size={20} color={palette.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );
});

type SocialButtonProps = {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  disabled?: boolean;
  onPress: () => void;
};

function SocialButton({ icon, label, disabled, onPress }: SocialButtonProps) {
  const { palette } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.socialButton,
        { backgroundColor: palette.surface, borderColor: palette.border },
        disabled && styles.disabled,
        pressed && !disabled && styles.pressed,
      ]}
    >
      <Ionicons name={icon} size={21} color={palette.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  keyboard: { flexGrow: 1 },
  pad: { paddingVertical: spacing.xl, gap: spacing.lg, flexGrow: 1, justifyContent: 'center' },
  header: { alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.sm },
  title: { ...typography.title, textAlign: 'center' },
  message: { textAlign: 'center' },
  form: { gap: spacing.md },
  modeRow: { flexDirection: 'row', borderRadius: radius.pill, padding: spacing.xs },
  modeButton: { flex: 1, alignItems: 'center', paddingVertical: spacing.sm, borderRadius: radius.pill },
  field: { minHeight: 54, borderWidth: 1, borderRadius: radius.lg, flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, gap: spacing.md },
  input: { flex: 1, ...typography.input, paddingVertical: spacing.md },
  eyeButton: { width: 44, height: 44, marginRight: -spacing.sm, alignItems: 'center', justifyContent: 'center' },
  fieldGap: { marginTop: spacing.xs },
  passwordHint: { marginTop: spacing.sm },
  buttonGap: { marginTop: spacing.sm },
  divider: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginVertical: spacing.xs },
  dividerLine: { flex: 1, height: 1 },
  socialRow: { flexDirection: 'row', justifyContent: 'center', gap: spacing.md },
  socialButton: { width: 48, height: 48, borderRadius: radius.pill, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.7, transform: [{ scale: 0.96 }] },
  disabled: { opacity: 0.5 },
  forgot: { textAlign: 'center', fontWeight: '600' },
  legal: { alignItems: 'center', paddingHorizontal: spacing.lg, marginTop: 'auto' },
  legalText: { textAlign: 'center', lineHeight: 18 },
  legalLink: { fontWeight: '600', lineHeight: 18 },
  legalRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', flexWrap: 'wrap' },
});
