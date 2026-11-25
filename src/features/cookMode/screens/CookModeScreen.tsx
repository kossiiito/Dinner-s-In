import { Ionicons } from '@expo/vector-icons';
import { usePreventRemove } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useKeepAwake } from 'expo-keep-awake';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { RootStackParamList } from '@/app/navigation/types';
import { CookStepPage } from '@/features/cookMode/components/CookStepPage';
import { IngredientChecklist } from '@/features/cookMode/components/IngredientChecklist';
import { useCookTimers } from '@/features/cookMode/hooks/useCookTimers';
import {
  clampStepIndex,
  nextStepIndex,
  prevStepIndex,
  stepProgress,
} from '@/features/cookMode/utils/cookSteps';
import { formatClock, remainingSeconds, runningCookTimers } from '@/features/cookMode/utils/cookTimers';
import { useStartCooking } from '@/features/pantry/hooks/useStartCooking';
import { isRecipeSafeForRestrictions } from '@/features/safety/allergenValidator';
import { useActiveAllergenRestrictions } from '@/features/safety/useActiveAllergenRestrictions';
import { track } from '@/shared/analytics/analytics';
import { bg } from '@/shared/i18n/strings';
import { radius, spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';
import { showAppDialog } from '@/shared/ui/dialog/showAppDialog';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';
import { ProgressBar } from '@/shared/ui/ProgressBar';

type Props = NativeStackScreenProps<RootStackParamList, 'CookMode'>;

const KEEP_AWAKE_TAG = 'cook-mode';

export function CookModeScreen({ navigation, route }: Props) {
  // Released automatically when the screen unmounts.
  useKeepAwake(KEEP_AWAKE_TAG);
  const { recipe, sessionId } = route.params;
  const { palette } = useAppTheme();
  const { width } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  // Root insets, not SafeAreaView: inside the iOS full-screen modal SafeAreaView
  // reported no top inset, so the header sat under the notch.
  const insets = useSafeAreaInsets();
  const rootStyle = [
    styles.root,
    {
      backgroundColor: palette.background,
      paddingTop: insets.top,
      paddingBottom: insets.bottom,
      paddingLeft: insets.left,
      paddingRight: insets.right,
    },
  ];
  const listRef = useRef<FlatList<string>>(null);

  const steps = useMemo(() => recipe.steps.map((step) => step.trim()).filter(Boolean), [recipe.steps]);
  const [index, setIndex] = useState(0);
  const [showIngredients, setShowIngredients] = useState(false);
  const [checked, setChecked] = useState<ReadonlySet<number>>(() => new Set());
  const [finished, setFinished] = useState(false);

  const cookTimers = useCookTimers(recipe.title);
  const { startCooking, isDeducting } = useStartCooking();
  const { restrictions, ready } = useActiveAllergenRestrictions();
  // Only a definite conflict closes the content: a failed background refetch must not drop
  // running timers mid-cook. Opening and Done both require ready restrictions.
  const blocked = ready && !isRecipeSafeForRestrictions(recipe, restrictions);
  const progress = stepProgress(index, steps.length);
  const otherRunning = runningCookTimers(cookTimers.timers).filter((t) => t.stepIndex !== index);

  const { stopAll } = cookTimers;
  useEffect(() => {
    if (blocked) stopAll();
  }, [blocked, stopAll]);

  usePreventRemove(cookTimers.hasRunning && !finished, ({ data }) => {
    showAppDialog({
      title: bg.cookMode.leaveTitle,
      message: bg.cookMode.leaveBody,
      actions: [
        { label: bg.cookMode.stay, tone: 'cancel' },
        { label: bg.cookMode.leave, tone: 'destructive', onPress: () => navigation.dispatch(data.action) },
      ],
    });
  });

  useEffect(() => {
    if (finished) navigation.goBack();
  }, [finished, navigation]);

  const goTo = useCallback(
    (target: number) => {
      const next = clampStepIndex(target, steps.length);
      setIndex(next);
      setShowIngredients(false);
      listRef.current?.scrollToOffset({ offset: next * width, animated: !reducedMotion });
    },
    [reducedMotion, steps.length, width],
  );

  // Keep the visible page aligned after a rotation or window resize (width only, not on every step).
  const indexRef = useRef(index);
  indexRef.current = index;
  useEffect(() => {
    listRef.current?.scrollToOffset({ offset: indexRef.current * width, animated: false });
  }, [width]);

  const onSwipeEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (width <= 0) return;
    setIndex(clampStepIndex(Math.round(event.nativeEvent.contentOffset.x / width), steps.length));
  };

  const toggleIngredient = useCallback((ingredientIndex: number) => {
    setChecked((previous) => {
      const next = new Set(previous);
      if (next.has(ingredientIndex)) next.delete(ingredientIndex);
      else next.add(ingredientIndex);
      return next;
    });
  }, []);

  const complete = useCallback(() => {
    stopAll();
    setFinished(true);
    track({ name: 'cook_mode_completed', props: {} });
  }, [stopAll]);

  const finish = () => {
    if (finished || isDeducting) return;
    // Nothing to deduct: finishing only closes cook mode.
    if (recipe.ingredients.length === 0) {
      complete();
      return;
    }
    startCooking(
      recipe.ingredients,
      {
        id: recipe.id,
        title: recipe.title,
        servings: recipe.servings,
        nutrition_per_100g: recipe.nutrition_per_100g,
        steps: recipe.steps,
        poolRecipeId: recipe.poolRecipeId,
        sessionId,
      },
      { onFinished: complete },
    );
  };

  const header = (
    <View style={styles.header}>
      <Pressable
        onPress={() => navigation.goBack()}
        accessibilityRole="button"
        accessibilityLabel={bg.cookMode.close}
        style={styles.iconButton}
      >
        <Ionicons name="close" size={28} color={palette.text} />
      </Pressable>
      <AppText variant="cardTitle" numberOfLines={1} style={styles.headerTitle}>
        {recipe.title}
      </AppText>
      {blocked ? (
        <View style={styles.iconButton} />
      ) : (
        <Pressable
          onPress={() => setShowIngredients((value) => !value)}
          accessibilityRole="button"
          accessibilityLabel={showIngredients ? bg.cookMode.showSteps : bg.cookMode.showIngredients}
          accessibilityState={{ selected: showIngredients }}
          style={[styles.iconButton, showIngredients && { backgroundColor: palette.primaryMuted }]}
        >
          <Ionicons
            name={showIngredients ? 'list' : 'list-outline'}
            size={26}
            color={showIngredients ? palette.primary : palette.text}
          />
        </Pressable>
      )}
    </View>
  );

  if (blocked) {
    return (
      <View style={rootStyle}>
        {header}
        <View style={styles.blocked}>
          <Ionicons name="warning-outline" size={40} color={palette.warningText} />
          <AppText variant="subtitle" style={styles.centered}>
            {bg.suggestions.allergenWarningTitle}
          </AppText>
          <AppText variant="muted" style={styles.centered}>
            {bg.suggestions.allergenWarningBody}
          </AppText>
          <PrimaryButton title={bg.cookMode.close} onPress={() => navigation.goBack()} />
        </View>
      </View>
    );
  }

  const doneButton = (
    <PrimaryButton
      title={bg.cookMode.done}
      accessibilityHint={recipe.ingredients.length > 0 ? bg.cookMode.doneHint : undefined}
      iconName="checkmark-done-outline"
      loading={isDeducting}
      disabled={finished || isDeducting}
      onPress={finish}
      style={styles.footerButton}
    />
  );

  return (
    <View style={rootStyle}>
      {header}

      {steps.length > 0 ? (
        <View
          style={styles.progress}
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={bg.cookMode.stepOf
            .replace('{current}', String(progress.current))
            .replace('{total}', String(progress.total))}
          accessibilityValue={{ min: 1, max: progress.total, now: progress.current }}
        >
          <AppText variant="meta">
            {bg.cookMode.stepOf
              .replace('{current}', String(progress.current))
              .replace('{total}', String(progress.total))}
          </AppText>
          <ProgressBar step={progress.current} total={progress.total} />
        </View>
      ) : null}

      {otherRunning.length > 0 ? (
        <View style={styles.runningStrip}>
          {otherRunning.map((timer) => {
            const remaining = formatClock(remainingSeconds(timer, cookTimers.now));
            const step = String(timer.stepIndex + 1);
            return (
              <Pressable
                key={timer.id}
                onPress={() => goTo(timer.stepIndex)}
                accessibilityRole="button"
                accessibilityLabel={bg.cookMode.runningTimer
                  .replace(/\{step\}/g, step)
                  .replace('{remaining}', remaining)}
                style={[styles.runningChip, { backgroundColor: palette.primaryMuted }]}
              >
                <Ionicons name="timer-outline" size={16} color={palette.primary} />
                <AppText variant="captionStrong" style={styles.tabular}>
                  {bg.cookMode.runningChip.replace('{step}', step).replace('{remaining}', remaining)}
                </AppText>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      <View style={styles.body}>
        {steps.length === 0 ? (
          recipe.ingredients.length > 0 ? (
            <IngredientChecklist ingredients={recipe.ingredients} checked={checked} onToggle={toggleIngredient} />
          ) : (
            <View style={styles.blocked}>
              <AppText variant="subtitle" style={styles.centered}>
                {bg.cookMode.noSteps}
              </AppText>
            </View>
          )
        ) : (
          <>
            <FlatList
              ref={listRef}
              data={steps}
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              keyExtractor={(_, stepIndex) => String(stepIndex)}
              getItemLayout={(_, stepIndex) => ({ length: width, offset: width * stepIndex, index: stepIndex })}
              extraData={[cookTimers.timers, cookTimers.now, cookTimers.notificationsOff, index]}
              onMomentumScrollEnd={onSwipeEnd}
              accessibilityHint={bg.cookMode.pagerHint}
              renderItem={({ item, index: stepIndex }) => (
                <CookStepPage
                  step={item}
                  stepIndex={stepIndex}
                  width={width}
                  active={stepIndex === index && !showIngredients}
                  timers={cookTimers.timers}
                  now={cookTimers.now}
                  notificationsOff={cookTimers.notificationsOff}
                  onStartTimer={cookTimers.start}
                  onStopTimer={cookTimers.stop}
                />
              )}
            />
            {showIngredients ? (
              <View style={[StyleSheet.absoluteFill, { backgroundColor: palette.background }]}>
                <IngredientChecklist
                  ingredients={recipe.ingredients}
                  checked={checked}
                  onToggle={toggleIngredient}
                />
              </View>
            ) : null}
          </>
        )}
      </View>

      <View style={[styles.footer, { borderColor: palette.border }]}>
        {steps.length > 0 ? (
          <PrimaryButton
            title={bg.cookMode.previous}
            variant="secondary"
            iconName="chevron-back"
            disabled={progress.isFirst}
            onPress={() => goTo(prevStepIndex(index, steps.length))}
            style={styles.footerButton}
          />
        ) : null}
        {progress.isLast ? (
          doneButton
        ) : (
          <PrimaryButton
            title={bg.cookMode.next}
            iconName="chevron-forward"
            onPress={() => goTo(nextStepIndex(index, steps.length))}
            style={styles.footerButton}
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  headerTitle: { flex: 1, textAlign: 'center' },
  iconButton: {
    width: 48,
    height: 48,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progress: { paddingHorizontal: spacing.lg, gap: spacing.sm },
  runningStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  runningChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
  },
  tabular: { fontVariant: ['tabular-nums'] },
  body: { flex: 1 },
  blocked: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    padding: spacing.lg,
  },
  centered: { textAlign: 'center' },
  footer: {
    flexDirection: 'row',
    gap: spacing.md,
    padding: spacing.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  footerButton: { flex: 1 },
});
