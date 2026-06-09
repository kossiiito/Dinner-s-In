import { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import React from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import type { MainTabParamList } from '@/app/navigation/types';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';
import { Screen } from '@/shared/ui/Screen';
import { AppText } from '@/shared/ui/AppText';
import { useSettingsStore, ThemePreference } from '@/shared/storage/settingsStore';
import { useAppTheme } from '@/shared/theme/ThemeProvider';

type Props = BottomTabScreenProps<MainTabParamList, 'Settings'>;

function open(url: string) {
  void Linking.openURL(url);
}

export function SettingsScreen({ navigation }: Props) {
  const { palette } = useAppTheme();
  const theme = useSettingsStore((s) => s.theme);
  const setTheme = useSettingsStore((s) => s.setTheme);

  const modes: ThemePreference[] = ['system', 'light', 'dark'];

  return (
    <Screen scroll>
      <View style={styles.pad}>
        <AppText variant="title">Settings</AppText>
        <AppText variant="muted">Store compliance: restore purchases, privacy links, Sign in with Apple parity.</AppText>

        <AppText style={styles.section}>Appearance</AppText>
        <View style={styles.row}>
          {modes.map((m) => (
            <Pressable
              key={m}
              onPress={() => setTheme(m)}
              style={[
                styles.chip,
                { borderColor: palette.border, backgroundColor: theme === m ? palette.primary : palette.card },
              ]}
            >
              <AppText style={{ color: theme === m ? palette.primaryContrast : palette.text }}>{m}</AppText>
            </Pressable>
          ))}
        </View>

        <PrimaryButton title="Manage subscription / Paywall" onPress={() => navigation.getParent()?.navigate('Paywall' as never)} />

        <AppText style={styles.section}>Legal & privacy</AppText>
        <PrimaryButton title="Privacy policy (placeholder)" variant="ghost" onPress={() => open('https://example.com/privacy')} />
        <PrimaryButton title="Terms of use (placeholder)" variant="ghost" onPress={() => open('https://example.com/terms')} />

        <AppText style={styles.section}>Compliance notes</AppText>
        <AppText variant="muted">
          • COPPA: do not knowingly collect personal data from children under 13 without verifiable parental consent.
          {'\n'}• Health: avoid disease claims; show “informational only” nutrition disclaimer (see product doc).
          {'\n'}• iOS: if Google Sign-In is offered alongside other third-party login, Apple Sign-In must be offered per
          guideline 4.8.
          {'\n'}• Subscriptions: expose “Restore purchases” (Paywall + here when billing ships).
        </AppText>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pad: { padding: 16, gap: 10 },
  section: { marginTop: 12, fontWeight: '700' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
  },
});
