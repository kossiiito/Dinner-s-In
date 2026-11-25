import { bg } from '@/shared/i18n/strings';

import { MAX_TIMER_SECONDS } from './parseDurations';

export type CookTimer = {
  id: string;
  stepIndex: number;
  seconds: number;
  /** Wall-clock end, so the countdown stays right after the app was in the background. */
  endsAt: number;
  status: 'running' | 'done';
};

export type CookTimers = Readonly<Record<string, CookTimer>>;

export function cookTimerId(stepIndex: number, durationIndex: number): string {
  return `${stepIndex}:${durationIndex}`;
}

/**
 * Scoped to one cook-mode session and one run of the timer, so cancelling a stopped run can
 * never cancel the notification of a restart that was scheduled in the meantime.
 */
export function cookTimerNotificationId(
  sessionKey: string,
  timer: Pick<CookTimer, 'id' | 'endsAt'>,
): string {
  return `${COOK_TIMER_NOTIFICATION_PREFIX}${sessionKey}:${timer.id}:${timer.endsAt}`;
}

export const COOK_TIMER_NOTIFICATION_PREFIX = 'cook-timer:';

export function startCookTimer(
  timers: CookTimers,
  input: { id: string; stepIndex: number; seconds: number; now: number },
): { timers: CookTimers; started: boolean } {
  const { id, stepIndex, seconds, now } = input;
  const valid = Number.isFinite(seconds) && seconds > 0 && seconds <= MAX_TIMER_SECONDS;
  if (!valid || timers[id]?.status === 'running') return { timers, started: false };
  return {
    timers: {
      ...timers,
      [id]: { id, stepIndex, seconds, endsAt: now + seconds * 1000, status: 'running' },
    },
    started: true,
  };
}

export function cancelCookTimer(timers: CookTimers, id: string): CookTimers {
  if (!(id in timers)) return timers;
  const { [id]: _removed, ...rest } = timers;
  return rest;
}

export function remainingSeconds(timer: CookTimer, now: number): number {
  return Math.max(0, Math.ceil((timer.endsAt - now) / 1000));
}

/** Marks expired running timers as done. `finished` lists each timer only on the tick it expires. */
export function settleCookTimers(
  timers: CookTimers,
  now: number,
): { timers: CookTimers; finished: CookTimer[] } {
  const finished = Object.values(timers).filter((t) => t.status === 'running' && t.endsAt <= now);
  if (finished.length === 0) return { timers, finished };
  const next: Record<string, CookTimer> = { ...timers };
  for (const timer of finished) next[timer.id] = { ...timer, status: 'done' };
  return { timers: next, finished: finished.map((t) => ({ ...t, status: 'done' as const })) };
}

/** Used when leaving or finishing: returns the running timers whose notifications must be cancelled. */
export function stopAllCookTimers(timers: CookTimers): { timers: CookTimers; cancelled: CookTimer[] } {
  return { timers: {}, cancelled: Object.values(timers).filter((t) => t.status === 'running') };
}

/** A scheduled notification still belongs to this exact run (not cancelled, finished or restarted). */
export function isTimerStillRunning(timers: CookTimers, id: string, endsAt: number): boolean {
  const timer = timers[id];
  return timer?.status === 'running' && timer.endsAt === endsAt;
}

export function runningCookTimers(timers: CookTimers): CookTimer[] {
  return Object.values(timers)
    .filter((t) => t.status === 'running')
    .sort((a, b) => a.endsAt - b.endsAt);
}

const pad = (value: number) => String(value).padStart(2, '0');

export function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`;
}

export function formatDurationLabel(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const parts: string[] = [];
  if (hours > 0) parts.push(`${hours} ${bg.cookMode.hourShort}`);
  if (minutes > 0) parts.push(`${minutes} ${bg.common.min}`);
  if (seconds > 0) parts.push(`${seconds} ${bg.cookMode.secShort}`);
  return parts.join(' ');
}
