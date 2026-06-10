import React, { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { useAuthActions } from '@/features/auth/hooks/useAuthActions';
import { bg } from '@/shared/i18n/strings';
import { spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { Card } from '@/shared/ui/Card';
import { Input } from '@/shared/ui/Input';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';
import { Screen } from '@/shared/ui/Screen';
import { AppText } from '@/shared/ui/AppText';

type Step = 'providers' | 'otp-sent' | 'verify';

export function AuthScreen() {
  const { palette } = useAppTheme();
  const { signInWithGoogle, signInWithApple, signInWithEmailOtp, verifyOtp } = useAuthActions();
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [step, setStep] = useState<Step>('providers');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : bg.common.error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen scroll>
      <View style={styles.pad}>
        <AppText style={{ fontSize: 48 }}>👋</AppText>
        <AppText variant="title">{bg.auth.title}</AppText>
        <AppText variant="muted">{bg.auth.subtitle}</AppText>

        {error ? <AppText style={{ color: palette.danger }}>{error}</AppText> : null}

        {step === 'providers' ? (
          <Card>
            <Input
              label={bg.auth.email}
              value={email}
              onChangeText={setEmail}
              placeholder="you@example.com"
              autoCapitalize="none"
              keyboardType="email-address"
            />
            <PrimaryButton
              title={bg.auth.continueEmail}
              loading={busy}
              onPress={() =>
                void run(async () => {
                  if (!email.trim()) throw new Error(bg.auth.enterEmail);
                  await signInWithEmailOtp(email);
                  setStep('otp-sent');
                })
              }
              style={styles.btnGap}
            />
            <PrimaryButton
              title={bg.auth.continueGoogle}
              variant="ghost"
              loading={busy}
              onPress={() => void run(signInWithGoogle)}
              style={styles.btnGap}
            />
            {Platform.OS === 'ios' ? (
              <PrimaryButton
                title={bg.auth.continueApple}
                variant="ghost"
                loading={busy}
                onPress={() => void run(signInWithApple)}
              />
            ) : null}
          </Card>
        ) : null}

        {step === 'otp-sent' || step === 'verify' ? (
          <Card>
            <AppText variant="muted">{bg.auth.otpSent} {email}</AppText>
            <Input
              value={otp}
              onChangeText={setOtp}
              placeholder={bg.auth.otpPlaceholder}
              keyboardType="number-pad"
              style={styles.btnGap}
            />
            <PrimaryButton
              title={bg.auth.verify}
              loading={busy}
              onPress={() =>
                void run(async () => {
                  if (!otp.trim()) throw new Error(bg.auth.enterCode);
                  await verifyOtp(email, otp);
                })
              }
              style={styles.btnGap}
            />
            <PrimaryButton title={bg.auth.differentEmail} variant="ghost" onPress={() => setStep('providers')} />
          </Card>
        ) : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pad: { padding: spacing.xl, gap: spacing.md },
  btnGap: { marginTop: spacing.md },
});
