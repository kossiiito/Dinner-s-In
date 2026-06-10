import React from 'react';
import { StyleSheet, View } from 'react-native';

import { radius } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';

type Props = {
  step: number;
  total: number;
};

export function ProgressBar({ step, total }: Props) {
  const { palette } = useAppTheme();
  const pct = Math.min(100, Math.round((step / total) * 100));

  return (
    <View style={[styles.track, { backgroundColor: palette.border }]}>
      <View style={[styles.fill, { width: `${pct}%`, backgroundColor: palette.primary }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { height: 6, borderRadius: radius.pill, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.pill },
});
