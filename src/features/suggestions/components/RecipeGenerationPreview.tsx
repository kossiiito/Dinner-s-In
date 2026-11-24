import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View, ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { radius, spacing } from '@/shared/theme/spacing';
import { typography } from '@/shared/theme/typography';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';
import { Card } from '@/shared/ui/Card';
import { Skeleton } from '@/shared/ui/Skeleton';

// Translucent white highlights; alpha variants cannot be derived from a palette token.
const SHEEN_CLEAR = 'rgba(255,255,255,0)';
const SHEEN_PEAK = 'rgba(255,255,255,0.55)';
const SHEEN_TRACK = 'rgba(255,255,255,0.28)';

type PreviewProps = {
  message: string;
  stepIndex: number;
  reduceMotion: boolean;
  progress?: SharedValue<number>;
};

type ButtonProps = {
  title: string;
  busyLabel: string;
  busy: boolean;
  progress: SharedValue<number>;
  disabled: boolean;
  onPress: () => void;
  style?: ViewStyle;
};

export function RecipeGenerationPreview({ message, stepIndex, reduceMotion, progress }: PreviewProps) {
  return (
    <Card style={styles.card}>
      <Skeleton height={24} style={{ marginBottom: spacing.sm }} />
      <Skeleton height={16} width="60%" />
      <Skeleton height={16} style={{ marginTop: spacing.sm }} />
      <Skeleton height={16} width="80%" style={{ marginTop: spacing.sm }} />
      <StepLabel message={message} stepIndex={stepIndex} reduceMotion={reduceMotion} />
      {progress ? <CardProgress progress={progress} /> : null}
      {reduceMotion ? null : <Shimmer />}
    </Card>
  );
}

function CardProgress({ progress }: { progress: SharedValue<number> }) {
  const { palette } = useAppTheme();
  const fillStyle = useAnimatedStyle(() => ({
    transform: [{ scaleX: Math.min(1, Math.max(0, progress.value)) }],
  }));

  return (
    <View
      style={[styles.cardTrack, { backgroundColor: palette.border }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Animated.View style={[styles.cardFill, { backgroundColor: palette.primary }, fillStyle]} />
    </View>
  );
}

export function RecipeGenerationButton({
  title,
  busyLabel,
  busy,
  progress,
  disabled,
  onPress,
  style,
}: ButtonProps) {
  const { palette } = useAppTheme();
  const fillStyle = useAnimatedStyle(() => ({
    transform: [{ scaleX: Math.min(1, Math.max(0, progress.value)) }],
  }));
  const label = busy ? busyLabel : title;

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled, busy }}
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: palette.brassMid,
          opacity: disabled && !busy ? 0.5 : pressed ? 0.88 : 1,
          transform: [{ scale: pressed && !disabled ? 0.98 : 1 }],
        },
        style,
      ]}
    >
      <Text
        style={[styles.label, { color: palette.onGradient }, busy ? styles.busyLabel : null]}
        numberOfLines={busy ? 2 : 1}
      >
        {label}
      </Text>
      {busy ? (
        <View style={styles.track} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Animated.View style={[styles.fill, { backgroundColor: palette.onGradient }, fillStyle]} />
        </View>
      ) : null}
    </Pressable>
  );
}

function StepLabel({
  message,
  stepIndex,
  reduceMotion,
}: {
  message: string;
  stepIndex: number;
  reduceMotion: boolean;
}) {
  const { palette } = useAppTheme();
  const opacity = useSharedValue(reduceMotion ? 1 : 0);
  const translateY = useSharedValue(reduceMotion ? 0 : 8);

  useEffect(() => {
    if (reduceMotion) {
      opacity.value = 1;
      translateY.value = 0;
      return;
    }
    opacity.value = 0;
    translateY.value = 8;
    opacity.value = withTiming(1, { duration: 280 });
    translateY.value = withTiming(0, { duration: 280 });
  }, [opacity, reduceMotion, stepIndex, translateY]);

  const animated = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }],
  }));

  return (
    <Animated.View style={[styles.step, animated]} accessibilityLiveRegion="polite">
      <AppText variant="caption" style={{ color: palette.textMuted }}>
        {message}
      </AppText>
    </Animated.View>
  );
}

function Shimmer() {
  const travel = useSharedValue(-1);

  useEffect(() => {
    travel.value = withRepeat(
      withTiming(1, { duration: 1400, easing: Easing.inOut(Easing.quad) }),
      -1,
      false,
    );
  }, [travel]);

  const animated = useAnimatedStyle(() => ({
    transform: [{ translateX: `${travel.value * 100}%` }],
  }));

  return (
    <Animated.View pointerEvents="none" style={[styles.shimmer, animated]}>
      <LinearGradient
        colors={[SHEEN_CLEAR, SHEEN_PEAK, SHEEN_CLEAR]}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={StyleSheet.absoluteFill}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: { overflow: 'hidden' },
  step: { marginTop: spacing.md },
  cardTrack: {
    marginTop: spacing.md,
    height: 3,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  cardFill: {
    height: '100%',
    width: '100%',
    transformOrigin: 'left center',
  },
  shimmer: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: '100%',
  },
  button: {
    minHeight: 56,
    borderRadius: radius.pill,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  label: {
    ...typography.button,
    textAlign: 'center',
    zIndex: 1,
  },
  busyLabel: {
    marginBottom: spacing.sm,
  },
  track: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    bottom: spacing.sm,
    height: 3,
    borderRadius: radius.pill,
    overflow: 'hidden',
    backgroundColor: SHEEN_TRACK,
    zIndex: 1,
  },
  fill: {
    height: '100%',
    width: '100%',
    transformOrigin: 'left center',
  },
});
