import { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import type { MainTabParamList } from '@/app/navigation/types';
import { useSuggestionsQuery } from '@/features/suggestions/hooks/useSuggestionsQuery';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';
import { Screen } from '@/shared/ui/Screen';
import { AppText } from '@/shared/ui/AppText';
import { useAppTheme } from '@/shared/theme/ThemeProvider';

type Props = BottomTabScreenProps<MainTabParamList, 'Suggestions'>;

export function SuggestionsScreen({ navigation }: Props) {
  const { palette } = useAppTheme();
  const { data, isLoading, refetch, isRefetching } = useSuggestionsQuery();

  return (
    <Screen scroll>
      <View style={styles.pad}>
        <AppText variant="title">Suggestions</AppText>
        <AppText variant="muted">Stubbed client query — will call Edge Function with quotas + cache keys.</AppText>
        {isLoading ? <ActivityIndicator color={palette.primary} /> : null}
        {data?.map((s) => (
          <View key={s.id} style={[styles.card, { borderColor: palette.border, backgroundColor: palette.card }]}>
            <AppText style={{ fontWeight: '700' }}>{s.title}</AppText>
            <AppText variant="muted">{s.reason}</AppText>
          </View>
        ))}
        <PrimaryButton title={isRefetching ? 'Refreshing…' : 'Refresh'} onPress={() => void refetch()} />
        <PrimaryButton
          title="Unlock more with Premium"
          variant="ghost"
          onPress={() => navigation.getParent()?.navigate('Paywall' as never)}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pad: { padding: 16, gap: 12 },
  card: { padding: 14, borderRadius: 12, borderWidth: 1, gap: 6 },
});
