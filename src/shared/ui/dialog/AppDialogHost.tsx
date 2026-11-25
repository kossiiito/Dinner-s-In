import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Modal, Platform, Pressable, StyleSheet, UIManager, useWindowDimensions, View } from 'react-native';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FullWindowOverlay } from 'react-native-screens';

import { bg } from '@/shared/i18n/strings';
import { cardShadow } from '@/shared/theme/shadows';
import { radius, spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';

import {
  completeDialogAction,
  dismissAppDialog,
  getDialogSnapshot,
  subscribeDialog,
  type ActiveDialog,
  type DialogAction,
  type DialogTone,
} from './showAppDialog';

// expo-blur 15 supports Dimezis on Android, but an older dev client may lack the view.
const hasNativeBlurView = Boolean(UIManager.getViewManagerConfig('ExpoBlurView'));

function pressHaptic(tone: DialogTone | undefined) {
  void import('expo-haptics')
    .then((Haptics) => {
      if (tone === 'destructive') {
        return Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      }
      return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    })
    .catch(() => undefined);
}

function DialogButton({ action, onPress }: { action: DialogAction; onPress: () => void }) {
  const { palette, scheme } = useAppTheme();
  const tone = action.tone ?? 'neutral';
  const backgroundColor =
    tone === 'primary'
      ? palette.primary
      : tone === 'destructive'
        ? palette.warningSurface
        : scheme === 'dark'
          ? palette.background
          : palette.cream;
  const color = tone === 'primary' ? palette.primaryContrast : tone === 'destructive' ? palette.danger : palette.text;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={action.label}
      style={({ pressed }) => [styles.button, { backgroundColor, opacity: pressed ? 0.88 : 1 }]}
    >
      {action.icon ? <Ionicons name={action.icon} size={18} color={color} /> : null}
      <AppText style={[styles.buttonLabel, { color }]}>{action.label}</AppText>
    </Pressable>
  );
}

function DialogBody({
  dialog,
  onAction,
}: {
  dialog: ActiveDialog;
  onAction: (action: DialogAction) => void;
}) {
  const main = dialog.actions.filter((action) => action.tone !== 'cancel');
  const cancel = dialog.actions.filter((action) => action.tone === 'cancel');

  return (
    <>
      <View style={styles.copy}>
        <AppText variant="subtitle" accessibilityRole="header">
          {dialog.title}
        </AppText>
        {dialog.message ? <AppText variant="meta">{dialog.message}</AppText> : null}
      </View>
      <View style={styles.actions}>
        {main.map((action, index) => (
          <DialogButton
            key={`${action.tone ?? 'neutral'}-${action.label}-${index}`}
            action={action}
            onPress={() => onAction(action)}
          />
        ))}
        {cancel.length > 0 ? (
          <View style={styles.cancelGroup}>
            {cancel.map((action, index) => (
              <DialogButton
                key={`cancel-${action.label}-${index}`}
                action={action}
                onPress={() => onAction(action)}
              />
            ))}
          </View>
        ) : null}
      </View>
    </>
  );
}

export function AppDialogHost() {
  const snapshot = useSyncExternalStore(subscribeDialog, getDialogSnapshot, getDialogSnapshot);
  const current = snapshot.current;
  const { palette, scheme } = useAppTheme();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const progress = useSharedValue(0);
  const travel = useSharedValue(windowHeight);
  const [mounted, setMounted] = useState<ActiveDialog | null>(null);
  const currentRef = useRef(current);
  const mountedIdRef = useRef<number | null>(null);
  const tokenRef = useRef(0);
  const handledRef = useRef(false);
  currentRef.current = current;

  useEffect(() => {
    travel.value = windowHeight;
  }, [travel, windowHeight]);

  const play = useCallback(
    (to: number, onEnd?: () => void) => {
      if (reducedMotion) {
        progress.value = to;
        onEnd?.();
        return;
      }
      progress.value = withTiming(to, { duration: to === 1 ? 240 : 180 }, (finished) => {
        if (finished && onEnd) runOnJS(onEnd)();
      });
    },
    [progress, reducedMotion],
  );

  useEffect(() => {
    const target = current;
    const mountedId = mountedIdRef.current;
    if (!target && mountedId == null) return;
    if (target?.id === mountedId) return;

    const token = ++tokenRef.current;
    const show = (next: ActiveDialog) => {
      handledRef.current = false;
      mountedIdRef.current = next.id;
      progress.value = reducedMotion ? 1 : 0;
      setMounted(next);
    };

    if (target && mountedId == null) {
      show(target);
      return;
    }

    play(0, () => {
      if (token !== tokenRef.current) return;
      const next = currentRef.current;
      if (!next) {
        mountedIdRef.current = null;
        setMounted(null);
        return;
      }
      show(next);
    });
  }, [current, play, progress, reducedMotion]);

  useEffect(() => {
    if (!mounted) return;
    play(1);
  }, [mounted, play]);

  const fadeStyle = useAnimatedStyle(() => ({ opacity: progress.value }));
  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: (1 - progress.value) * travel.value }],
  }));
  const centerStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ scale: 0.96 + progress.value * 0.04 }],
  }));

  const runAction = (action: DialogAction) => {
    if (handledRef.current) return;
    handledRef.current = true;
    pressHaptic(action.tone);
    completeDialogAction(action.onPress);
  };

  const onBackdrop = () => {
    if (handledRef.current) return;
    handledRef.current = true;
    dismissAppDialog();
  };

  const scrim = hasNativeBlurView ? palette.scrimBlur : palette.scrim;
  const surface = {
    backgroundColor: palette.card,
    borderColor: palette.border,
  };

  const content = mounted ? (
        <View style={styles.fill}>
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, fadeStyle]}>
            {hasNativeBlurView ? (
              <BlurView
                intensity={24}
                tint={scheme === 'dark' ? 'dark' : 'light'}
                experimentalBlurMethod={Platform.OS === 'android' ? 'dimezisBlurView' : undefined}
                style={StyleSheet.absoluteFill}
              />
            ) : null}
            <View style={[StyleSheet.absoluteFill, { backgroundColor: scrim }]} />
          </Animated.View>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={onBackdrop}
            accessibilityElementsHidden
            importantForAccessibility="no"
          />
          {mounted.presentation === 'sheet' ? (
            <View style={styles.dock} pointerEvents="box-none">
              <Animated.View
                accessibilityViewIsModal
                style={[
                  styles.sheet,
                  reducedMotion ? fadeStyle : sheetStyle,
                  cardShadow(scheme),
                  surface,
                  { paddingBottom: Math.max(insets.bottom, spacing.lg) },
                ]}
              >
                <DialogBody dialog={mounted} onAction={runAction} />
              </Animated.View>
            </View>
          ) : (
            <View
              style={[styles.centerDock, { paddingTop: insets.top + spacing.lg, paddingBottom: insets.bottom + spacing.lg }]}
              pointerEvents="box-none"
            >
              <Animated.View
                accessibilityViewIsModal
                style={[
                  styles.card,
                  reducedMotion ? fadeStyle : centerStyle,
                  cardShadow(scheme),
                  surface,
                ]}
              >
                <DialogBody dialog={mounted} onAction={runAction} />
              </Animated.View>
            </View>
          )}
        </View>
      ) : null;

  // iOS: a native-stack modal (cook mode, receipt scan, paywall) already presents a
  // view controller, so a Modal opened from the root stays hidden under it. The
  // overlay lives in its own window above every screen.
  if (Platform.OS === 'ios') {
    return content ? (
      <FullWindowOverlay unstable_accessibilityContainerViewIsModal>{content}</FullWindowOverlay>
    ) : null;
  }

  return (
    <Modal
      visible={mounted != null}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onBackdrop}
    >
      {content}
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  dock: { flex: 1, justifyContent: 'flex-end' },
  centerDock: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  sheet: {
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    borderWidth: 1,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.xl,
    gap: spacing.lg,
    borderBottomWidth: 0,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
    borderRadius: radius.xl,
    borderWidth: 1,
    padding: spacing.xxl,
    gap: spacing.lg,
  },
  copy: { gap: spacing.xs },
  actions: { gap: spacing.sm },
  cancelGroup: { marginTop: spacing.sm, gap: spacing.sm },
  button: {
    minHeight: 48,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  buttonLabel: {
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
});
