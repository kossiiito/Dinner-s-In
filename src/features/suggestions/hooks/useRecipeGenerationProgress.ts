import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { useSharedValue, type SharedValue } from 'react-native-reanimated';

import {
  asymptoticProgress,
  GENERATION_FINISH_MS,
  GENERATION_STEP_MS,
} from '@/features/suggestions/utils/generationProgress';
import { bg } from '@/shared/i18n/strings';

export type RecipeGenerationPhase = 'idle' | 'pending' | 'success' | 'insufficient' | 'error';

function lightHaptic() {
  void import('expo-haptics')
    .then((Haptics) => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light))
    .catch(() => undefined);
}

export function useRecipeGenerationProgress(
  phase: RecipeGenerationPhase,
  steps: readonly string[] = bg.suggestions.generationSteps,
) {
  const progress = useSharedValue(0);
  const [stepIndex, setStepIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [trackedPhase, setTrackedPhase] = useState(phase);
  const hadReveal = useRef(false);

  if (phase !== trackedPhase) {
    setTrackedPhase(phase);
    if (phase === 'pending') {
      setStepIndex(0);
      setBusy(true);
      setRevealed(false);
    } else if (phase === 'success') {
      setBusy(true);
      setRevealed(false);
    } else if (phase === 'error') {
      setBusy(false);
      setStepIndex(0);
      setRevealed(hadReveal.current);
    } else {
      setBusy(false);
      setStepIndex(0);
      setRevealed(false);
      hadReveal.current = false;
    }
  }

  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (mounted) setReduceMotion(enabled);
    });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);

  // An effect, not the render block above: Reanimated forbids writing a shared
  // value during render. 'success' keeps the value to animate from it.
  useEffect(() => {
    if (phase !== 'success') progress.value = 0;
  }, [phase, progress]);

  useEffect(() => {
    if (phase !== 'pending') return;
    const started = Date.now();
    let frame = requestAnimationFrame(function tick() {
      progress.value = asymptoticProgress(Date.now() - started);
      frame = requestAnimationFrame(tick);
    });
    const interval = setInterval(() => {
      setStepIndex((current) => (steps.length > 0 ? (current + 1) % steps.length : 0));
      lightHaptic();
    }, GENERATION_STEP_MS);
    return () => {
      cancelAnimationFrame(frame);
      clearInterval(interval);
    };
  }, [phase, progress, steps]);

  useEffect(() => {
    if (phase !== 'success') return;
    const from = progress.value;
    const started = Date.now();
    let frame = 0;
    const tick = () => {
      const t = Math.min(1, (Date.now() - started) / GENERATION_FINISH_MS);
      const eased = 1 - (1 - t) ** 3;
      progress.value = from + (1 - from) * eased;
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    const timeout = setTimeout(() => {
      hadReveal.current = true;
      setRevealed(true);
      setBusy(false);
    }, GENERATION_FINISH_MS);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timeout);
    };
  }, [phase, progress]);

  return {
    progress: progress as SharedValue<number>,
    stepIndex,
    message: steps[stepIndex] ?? steps[0] ?? '',
    revealed,
    busy,
    reduceMotion,
  };
}
