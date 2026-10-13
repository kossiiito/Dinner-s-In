import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  getGettingStartedPercent,
  type GettingStartedProgress,
} from '@/features/home/state/gettingStartedStore';
import { bg } from '@/shared/i18n/strings';
import { spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';
import { Card } from '@/shared/ui/Card';
import { ProgressBar } from '@/shared/ui/ProgressBar';

type Props = {
  progress: GettingStartedProgress;
  pantryCount: number;
  onScanReceipt: () => void;
  onOpenPantry: () => void;
  onGenerateRecipe: () => void;
};

type CheckpointProps = {
  label: string;
  complete: boolean;
  emphasized?: boolean;
  onPress?: () => void;
};

function Checkpoint({ label, complete, emphasized = false, onPress }: CheckpointProps) {
  const { palette } = useAppTheme();
  const accent = emphasized ? palette.primary : undefined;

  return (
    <Pressable
      accessibilityRole={onPress && !complete ? 'button' : undefined}
      accessibilityState={{ disabled: complete }}
      disabled={complete || !onPress}
      onPress={onPress}
      style={({ pressed }) => [styles.checkpoint, pressed && styles.pressed]}
    >
      <Ionicons
        name={complete ? 'checkmark-circle' : 'ellipse-outline'}
        size={22}
        color={complete ? palette.success : palette.textMuted}
      />
      <AppText
        variant={complete ? 'muted' : 'label'}
        style={[styles.checkpointLabel, accent ? { color: accent } : null]}
      >
        {label}
      </AppText>
      {!complete && onPress ? (
        <Ionicons name="chevron-forward" size={18} color={accent ?? palette.textMuted} />
      ) : null}
    </Pressable>
  );
}

export function GettingStartedCard({
  progress,
  pantryCount,
  onScanReceipt,
  onOpenPantry,
  onGenerateRecipe,
}: Props) {
  const percent = getGettingStartedPercent(progress);
  const nextStep = !progress.receiptScanned
    ? 'receipt'
    : !progress.pantryReady
      ? 'pantry'
      : !progress.recipeGenerated
        ? 'recipe'
        : null;

  return (
    <Card style={styles.card}>
      <View style={styles.header}>
        <View style={styles.titleWrap}>
          <AppText variant="subtitle">{bg.home.gettingStartedTitle}</AppText>
        </View>
        <AppText variant="label">{bg.home.progressPercent.replace('{percent}', String(percent))}</AppText>
      </View>

      <ProgressBar step={percent} total={100} />

      <View style={styles.checkpoints}>
        <Checkpoint label={bg.home.checkpointAccount} complete />
        <Checkpoint
          label={bg.home.checkpointReceipt}
          complete={progress.receiptScanned}
          emphasized={nextStep === 'receipt'}
          onPress={onScanReceipt}
        />
        <Checkpoint
          label={bg.home.checkpointPantry
            .replace('{count}', String(Math.min(pantryCount, 5)))}
          complete={progress.pantryReady}
          emphasized={nextStep === 'pantry'}
          onPress={onOpenPantry}
        />
        <Checkpoint
          label={bg.home.checkpointRecipe}
          complete={progress.recipeGenerated}
          emphasized={nextStep === 'recipe'}
          onPress={onGenerateRecipe}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  titleWrap: { flex: 1, gap: spacing.xs },
  checkpoints: { gap: spacing.xs },
  checkpoint: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  checkpointLabel: { flex: 1 },
  pressed: { opacity: 0.7 },
});
