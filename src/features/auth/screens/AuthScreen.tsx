import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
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

type Step = 'providers' | 'otp-sent' | 'verify';
type PasswordMode = 'login' | 'register';

export function AuthScreen() {
  const { palette } = useAppTheme();
  const {
    signInWithGoogle,
    signInWithApple,
    signInWithFacebook,
    signInWithEmailOtp,
    verifyOtp,
    signInWithPassword,
    signUpWithPassword,
    requestPasswordReset,
    updatePassword,
  } = useAuthActions();
  const { isPasswordRecovery } = useAuthSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [step, setStep] = useState<Step | 'forgot' | 'reset'>('providers');
  const [passwordMode, setPasswordMode] = useState<PasswordMode>('login');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  React.useEffect(() => {
    if (isPasswordRecovery) setStep('reset');
  }, [isPasswordRecovery]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : bg.common.error);
    } finally {
      setBusy(false);
    }
  };

  const submitPassword = () =>
    void run(async () => {
      if (!email.trim()) throw new Error(bg.auth.enterEmail);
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
      if (password.length < MIN_PASSWORD_LENGTH) throw new Error('New password must be at least 8 characters.');
      if (password !== confirmPassword) throw new Error('Passwords do not match.');
      await updatePassword(password);
      setPassword('');
      setConfirmPassword('');
      setNotice('Your password has been updated. You can now sign in.');
      setStep('providers');
    });

  const requestReset = () =>
    void run(async () => {
      if (!email.trim()) throw new Error('Enter your email address.');
      await requestPasswordReset(email);
      setStep('forgot');
      setNotice('Check your email for a password reset link. Open it on this device to continue.');
    });

  return (
    <Screen scroll padded edges={['top', 'left', 'right', 'bottom']}>
      <KeyboardAvoidingView style={styles.keyboard} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.pad}>
          <View style={styles.header}>
            <AppText variant="title" style={styles.title}>
              {isRegister ? 'Create account' : 'Welcome back'}
            </AppText>
            <AppText variant="muted" style={styles.subtitle}>
              {isRegister
                ? 'Sign up with your email to save recipes, organize your cooking, and explore delicious meals anytime.'
                : 'Sign in with your email to access your saved recipes, meal plans, and favorite dishes.'}
            </AppText>
          </View>

          {error ? <AppText style={[styles.message, { color: palette.danger }]}>{error}</AppText> : null}
          {notice ? <AppText style={[styles.message, { color: palette.success }]}>{notice}</AppText> : null}

          {step === 'providers' ? (
            <View style={styles.form}>
              <View style={[styles.modeRow, { backgroundColor: palette.cream }]}>
                <Pressable
                  accessibilityRole="tab"
                  accessibilityState={{ selected: !isRegister }}
                  onPress={() => setPasswordMode('login')}
                  style={[styles.modeButton, !isRegister && { backgroundColor: palette.surface }]}
                >
                  <AppText style={!isRegister && { color: palette.primary, fontWeight: '700' }}>Log In</AppText>
                </Pressable>
                <Pressable
                  accessibilityRole="tab"
                  accessibilityState={{ selected: isRegister }}
                  onPress={() => setPasswordMode('register')}
                  style={[styles.modeButton, isRegister && { backgroundColor: palette.surface }]}
                >
                  <AppText style={isRegister && { color: palette.primary, fontWeight: '700' }}>Sign Up</AppText>
                </Pressable>
              </View>

              <AuthField icon="mail-outline" placeholder="Email Address" value={email} onChangeText={setEmail}
                autoCapitalize="none" keyboardType="email-address" autoComplete="email" textContentType="emailAddress" />
              <AuthField
                icon="lock-closed-outline"
                placeholder="Password"
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                autoCapitalize="none"
                autoComplete={isRegister ? 'new-password' : 'password'}
                textContentType={isRegister ? 'newPassword' : 'password'}
                fieldStyle={styles.fieldGap}
              />
              {isRegister ? (
                <AuthField
                  icon="lock-closed-outline"
                  placeholder="Confirm Password"
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  secureTextEntry
                  autoCapitalize="none"
                  autoComplete="new-password"
                  textContentType="newPassword"
                  fieldStyle={styles.fieldGap}
                />
              ) : null}

              <PrimaryButton
                title={isRegister ? 'Create Account' : 'Log In'}
                variant="primary"
                loading={busy}
                onPress={submitPassword}
                style={styles.buttonGap}
              />
              {!isRegister ? (
                <Pressable accessibilityRole="button" onPress={() => setStep('forgot')}>
                  <AppText style={[styles.forgot, { color: palette.primary }]}>Forgot password?</AppText>
                </Pressable>
              ) : null}

              <View style={styles.switchRow}>
                <AppText variant="caption">
                  {isRegister ? 'Already have an account? ' : "Don't have an account? "}
                </AppText>
                <Pressable onPress={() => setPasswordMode(isRegister ? 'login' : 'register')}>
                  <AppText variant="caption" style={{ color: palette.text, fontWeight: '700' }}>
                    {isRegister ? 'Log In' : 'Sign Up'}
                  </AppText>
                </Pressable>
              </View>

              <View style={styles.divider}>
                <View style={[styles.dividerLine, { backgroundColor: palette.border }]} />
                <AppText variant="caption">or</AppText>
                <View style={[styles.dividerLine, { backgroundColor: palette.border }]} />
              </View>

              <View style={styles.socialRow}>
                <SocialButton icon="logo-google" label="Continue with Google" onPress={() => void run(signInWithGoogle)} />
                {Platform.OS === 'ios' ? (
                  <SocialButton icon="logo-apple" label="Continue with Apple" onPress={() => void run(signInWithApple)} />
                ) : null}
                <SocialButton icon="logo-facebook" label="Continue with Facebook" onPress={() => void run(signInWithFacebook)} />
              </View>

              <PrimaryButton
                title="Send email code"
                variant="ghost"
                loading={busy}
                onPress={() =>
                  void run(async () => {
                    if (!email.trim()) throw new Error(bg.auth.enterEmail);
                    await signInWithEmailOtp(email);
                    setStep('otp-sent');
                  })
                }
                style={styles.otpButton}
              />
            </View>
          ) : null}

          {step === 'forgot' ? (
            <View style={styles.form}>
              <AppText variant="subtitle">Reset your password</AppText>
              <AppText variant="muted">Enter your email and we will send a secure reset link.</AppText>
              <AuthField icon="mail-outline" placeholder="Email Address" value={email} onChangeText={setEmail}
                autoCapitalize="none" keyboardType="email-address" autoComplete="email" textContentType="emailAddress" />
              <PrimaryButton title="Send reset email" variant="primary" loading={busy} onPress={requestReset} />
              <PrimaryButton title="Back to login" variant="ghost" onPress={() => setStep('providers')} />
            </View>
          ) : null}

          {step === 'reset' ? (
            <View style={styles.form}>
              <AppText variant="subtitle">Create a new password</AppText>
              <AppText variant="muted">Your identity was verified through the secure email recovery link.</AppText>
              <AuthField icon="lock-closed-outline" placeholder="New password" value={password} onChangeText={setPassword}
                secureTextEntry autoCapitalize="none" autoComplete="new-password" textContentType="newPassword" />
              <AuthField icon="lock-closed-outline" placeholder="Confirm new password" value={confirmPassword}
                onChangeText={setConfirmPassword} secureTextEntry autoCapitalize="none" autoComplete="new-password"
                textContentType="newPassword" fieldStyle={styles.fieldGap} />
              <PrimaryButton title="Update password" variant="primary" loading={busy} onPress={submitReset} />
            </View>
          ) : null}

          {step === 'otp-sent' || step === 'verify' ? (
            <View style={styles.form}>
              <AppText variant="muted">{bg.auth.otpSent} {email}</AppText>
              <AuthField icon="keypad-outline" value={otp} onChangeText={setOtp} placeholder="6-digit code"
                keyboardType="number-pad" fieldStyle={styles.fieldGap} />
              <PrimaryButton title="Verify code" variant="primary" loading={busy} onPress={() => void run(async () => {
                if (!otp.trim()) throw new Error(bg.auth.enterCode);
                await verifyOtp(email, otp);
              })} style={styles.buttonGap} />
              <PrimaryButton title="Use a different email" variant="ghost" onPress={() => setStep('providers')} />
            </View>
          ) : null}

          <AppText variant="caption" style={styles.legal}>
            By continuing, you agree to our{'\n'}
            <AppText
              variant="caption"
              style={{ color: palette.text, fontWeight: '600' }}
              onPress={() => void Linking.openURL(env.termsUrl)}
            >Terms of Service</AppText>
            {' and '}
            <AppText
              variant="caption"
              style={{ color: palette.text, fontWeight: '600' }}
              onPress={() => void Linking.openURL(env.privacyUrl)}
            >Privacy Policy</AppText>
          </AppText>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

type AuthFieldProps = Omit<React.ComponentProps<typeof TextInput>, 'style'> & {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  fieldStyle?: ViewStyle;
};

function AuthField({ icon, fieldStyle, ...props }: AuthFieldProps) {
  const { palette } = useAppTheme();
  return (
    <View style={[styles.field, { backgroundColor: palette.surface, borderColor: palette.border }, fieldStyle]}>
      <Ionicons name={icon} size={18} color={palette.textMuted} />
      <TextInput {...props} placeholderTextColor={palette.textMuted} style={[styles.input, { color: palette.text }]} />
    </View>
  );
}

type SocialButtonProps = {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  onPress: () => void;
};

function SocialButton({ icon, label, onPress }: SocialButtonProps) {
  const { palette } = useAppTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={({ pressed }) => [styles.socialButton, { backgroundColor: palette.surface, borderColor: palette.border },
        pressed && styles.pressed]}>
      <Ionicons name={icon} size={21} color={palette.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  keyboard: { flexGrow: 1 },
  pad: { paddingVertical: spacing.xl, gap: spacing.lg, flexGrow: 1, justifyContent: 'center' },
  header: { alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.sm },
  title: { ...typography.title, textAlign: 'center' },
  subtitle: { ...typography.body, textAlign: 'center', maxWidth: 330 },
  message: { textAlign: 'center' },
  form: { gap: spacing.md },
  modeRow: { flexDirection: 'row', borderRadius: radius.pill, padding: spacing.xs },
  modeButton: { flex: 1, alignItems: 'center', paddingVertical: spacing.sm, borderRadius: radius.pill },
  field: { minHeight: 54, borderWidth: 1, borderRadius: radius.xl, flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, gap: spacing.md },
  input: { flex: 1, ...typography.input, paddingVertical: spacing.md },
  fieldGap: { marginTop: spacing.xs },
  buttonGap: { marginTop: spacing.sm },
  switchRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center' },
  divider: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginVertical: spacing.xs },
  dividerLine: { flex: 1, height: 1 },
  socialRow: { flexDirection: 'row', justifyContent: 'center', gap: spacing.md },
  socialButton: { width: 48, height: 48, borderRadius: radius.pill, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.7, transform: [{ scale: 0.96 }] },
  otpButton: { marginTop: spacing.xs },
  forgot: { textAlign: 'center', fontWeight: '600' },
  legal: { textAlign: 'center', lineHeight: 18, paddingHorizontal: spacing.lg, marginTop: 'auto' },
});
