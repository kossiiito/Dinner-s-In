import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, AppState } from 'react-native';

import {
  cancelCookTimerNotification,
  scheduleCookTimerNotification,
} from '@/features/cookMode/services/cookTimerNotifications';
import {
  cancelCookTimer,
  cookTimerNotificationId,
  formatDurationLabel,
  isTimerStillRunning,
  runningCookTimers,
  settleCookTimers,
  startCookTimer,
  stopAllCookTimers,
  type CookTimers,
} from '@/features/cookMode/utils/cookTimers';
import { bg } from '@/shared/i18n/strings';
import { lightImpact } from '@/shared/ui/haptics';

const newSessionKey = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/**
 * Step timers for one cook-mode visit. Each running timer has a scheduled local notification;
 * stopping a timer, finishing, or leaving the screen cancels the ones still pending.
 */
export function useCookTimers(recipeTitle: string) {
  const [sessionKey] = useState(newSessionKey);
  const [timers, setTimers] = useState<CookTimers>({});
  const [now, setNow] = useState(() => Date.now());
  const [notificationsOff, setNotificationsOff] = useState(false);
  // The ref is the source of truth so async callbacks and the unmount cleanup see the latest timers.
  const timersRef = useRef<CookTimers>({});
  const aliveRef = useRef(true);

  const commit = useCallback((next: CookTimers) => {
    timersRef.current = next;
    setTimers(next);
  }, []);

  const hasRunning = useMemo(() => runningCookTimers(timers).length > 0, [timers]);

  useEffect(() => {
    if (!hasRunning) return;
    const tick = () => {
      const current = Date.now();
      setNow(current);
      const { timers: next, finished } = settleCookTimers(timersRef.current, current);
      if (finished.length === 0) return;
      commit(next);
      lightImpact();
      for (const timer of finished) {
        AccessibilityInfo.announceForAccessibility(
          bg.cookMode.timerDoneAnnounce.replace('{step}', String(timer.stepIndex + 1)),
        );
      }
    };
    const interval = setInterval(tick, 1000);
    // Intervals pause in the background; refresh as soon as the app is back.
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') tick();
    });
    return () => {
      clearInterval(interval);
      subscription.remove();
    };
  }, [commit, hasRunning]);

  const cancelNotifications = useCallback(
    (cancelled: Array<{ id: string; endsAt: number }>) => {
      for (const timer of cancelled) {
        void cancelCookTimerNotification(cookTimerNotificationId(sessionKey, timer));
      }
    },
    [sessionKey],
  );

  const start = useCallback(
    (id: string, stepIndex: number, seconds: number) => {
      const current = Date.now();
      const result = startCookTimer(timersRef.current, { id, stepIndex, seconds, now: current });
      const timer = result.timers[id];
      if (!result.started || !timer) return;
      commit(result.timers);
      setNow(current);

      const identifier = cookTimerNotificationId(sessionKey, timer);
      void scheduleCookTimerNotification({
        identifier,
        endsAt: timer.endsAt,
        title: bg.cookMode.notifyTitle,
        body: bg.cookMode.notifyBody
          .replace('{title}', recipeTitle)
          .replace('{step}', String(stepIndex + 1))
          .replace('{duration}', formatDurationLabel(seconds)),
      }).then((scheduled) => {
        if (!scheduled) {
          if (aliveRef.current) setNotificationsOff(true);
          return;
        }
        // Scheduling is async: the user may have stopped the timer or left in the meantime.
        if (!aliveRef.current || !isTimerStillRunning(timersRef.current, id, timer.endsAt)) {
          void cancelCookTimerNotification(identifier);
        }
      });
    },
    [commit, recipeTitle, sessionKey],
  );

  const stop = useCallback(
    (id: string) => {
      const timer = timersRef.current[id];
      if (!timer) return;
      commit(cancelCookTimer(timersRef.current, id));
      if (timer.status === 'running') cancelNotifications([timer]);
    },
    [cancelNotifications, commit],
  );

  const stopAll = useCallback(() => {
    const { timers: next, cancelled } = stopAllCookTimers(timersRef.current);
    commit(next);
    cancelNotifications(cancelled);
  }, [cancelNotifications, commit]);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      cancelNotifications(stopAllCookTimers(timersRef.current).cancelled);
    };
  }, [cancelNotifications]);

  return { timers, now, hasRunning, notificationsOff, start, stop, stopAll };
}
