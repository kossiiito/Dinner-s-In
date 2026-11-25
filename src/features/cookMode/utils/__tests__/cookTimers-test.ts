import { MAX_TIMER_SECONDS } from '../parseDurations';
import {
  cancelCookTimer,
  cookTimerId,
  cookTimerNotificationId,
  formatClock,
  formatDurationLabel,
  isTimerStillRunning,
  remainingSeconds,
  runningCookTimers,
  settleCookTimers,
  startCookTimer,
  stopAllCookTimers,
  type CookTimers,
} from '../cookTimers';

const NOW = 1_700_000_000_000;

function started(timers: CookTimers, id: string, seconds: number, now = NOW) {
  return startCookTimer(timers, { id, stepIndex: 0, seconds, now });
}

describe('cookTimerId', () => {
  it('is stable per step and per duration within the step', () => {
    expect(cookTimerId(2, 1)).toBe('2:1');
    expect(cookTimerId(2, 1)).toBe(cookTimerId(2, 1));
    expect(cookTimerId(2, 0)).not.toBe(cookTimerId(0, 2));
  });

  it('builds a notification id scoped to one session and one run of the timer', () => {
    expect(cookTimerNotificationId('abc', { id: '2:1', endsAt: 5000 })).toBe('cook-timer:abc:2:1:5000');
    expect(cookTimerNotificationId('abc', { id: '2:1', endsAt: 5000 })).not.toBe(
      cookTimerNotificationId('abc', { id: '2:1', endsAt: 9000 }),
    );
  });
});

describe('startCookTimer', () => {
  it('starts a running timer that ends after the duration', () => {
    const { timers, started: didStart } = started({}, '0:0', 600);
    expect(didStart).toBe(true);
    expect(timers['0:0']).toEqual({
      id: '0:0',
      stepIndex: 0,
      seconds: 600,
      endsAt: NOW + 600_000,
      status: 'running',
    });
  });

  it('ignores a second start while the same timer runs', () => {
    const first = started({}, '0:0', 600).timers;
    const again = started(first, '0:0', 600, NOW + 5_000);
    expect(again.started).toBe(false);
    expect(again.timers).toBe(first);
  });

  it('restarts a timer that already finished', () => {
    const first = started({}, '0:0', 60).timers;
    const settled = settleCookTimers(first, NOW + 61_000).timers;
    const again = started(settled, '0:0', 60, NOW + 70_000);
    expect(again.started).toBe(true);
    expect(again.timers['0:0']?.endsAt).toBe(NOW + 130_000);
    expect(again.timers['0:0']?.status).toBe('running');
  });

  it('rejects zero, negative, non-finite and too long durations', () => {
    for (const seconds of [0, -5, Number.NaN, Number.POSITIVE_INFINITY, MAX_TIMER_SECONDS + 1]) {
      const result = started({}, '0:0', seconds);
      expect(result.started).toBe(false);
      expect(result.timers).toEqual({});
    }
  });

  it('keeps other timers when one starts', () => {
    const one = started({}, '0:0', 60).timers;
    const two = started(one, '1:0', 120).timers;
    expect(Object.keys(two).sort()).toEqual(['0:0', '1:0']);
  });
});

describe('remainingSeconds', () => {
  it('rounds up partial seconds and never goes below zero', () => {
    const timer = started({}, '0:0', 60).timers['0:0']!;
    expect(remainingSeconds(timer, NOW)).toBe(60);
    expect(remainingSeconds(timer, NOW + 500)).toBe(60);
    expect(remainingSeconds(timer, NOW + 59_001)).toBe(1);
    expect(remainingSeconds(timer, NOW + 60_000)).toBe(0);
    expect(remainingSeconds(timer, NOW + 999_999)).toBe(0);
  });
});

describe('settleCookTimers', () => {
  it('marks only expired running timers as done and reports them once', () => {
    let timers = started({}, 'a', 60).timers;
    timers = started(timers, 'b', 600).timers;

    const first = settleCookTimers(timers, NOW + 60_000);
    expect(first.finished.map((t) => t.id)).toEqual(['a']);
    expect(first.timers.a?.status).toBe('done');
    expect(first.timers.b?.status).toBe('running');

    const second = settleCookTimers(first.timers, NOW + 61_000);
    expect(second.finished).toEqual([]);
    expect(second.timers).toBe(first.timers);
  });

  it('handles an empty set', () => {
    const result = settleCookTimers({}, NOW);
    expect(result.finished).toEqual([]);
    expect(result.timers).toEqual({});
  });
});

describe('cancelCookTimer and stopAllCookTimers', () => {
  it('removes one timer', () => {
    const timers = started({}, 'a', 60).timers;
    expect(cancelCookTimer(timers, 'a')).toEqual({});
    expect(cancelCookTimer(timers, 'missing')).toBe(timers);
  });

  it('stops everything when leaving mid-timer and lists the running timers to cancel', () => {
    let timers = started({}, 'a', 60).timers;
    timers = started(timers, 'b', 600).timers;
    timers = settleCookTimers(timers, NOW + 60_000).timers;

    const stopped = stopAllCookTimers(timers);
    expect(stopped.timers).toEqual({});
    expect(stopped.cancelled.map((t) => t.id)).toEqual(['b']);
  });

  it('is a no-op the second time (finishing twice)', () => {
    const timers = started({}, 'a', 60).timers;
    const first = stopAllCookTimers(timers);
    const second = stopAllCookTimers(first.timers);
    expect(second.cancelled).toEqual([]);
    expect(second.timers).toEqual({});
  });
});

describe('isTimerStillRunning', () => {
  it('confirms the exact run a scheduled notification belongs to', () => {
    const timers = started({}, 'a', 60).timers;
    expect(isTimerStillRunning(timers, 'a', NOW + 60_000)).toBe(true);
  });

  it('rejects a cancelled, finished or restarted timer', () => {
    const timers = started({}, 'a', 60).timers;
    expect(isTimerStillRunning(cancelCookTimer(timers, 'a'), 'a', NOW + 60_000)).toBe(false);
    const settled = settleCookTimers(timers, NOW + 60_000).timers;
    expect(isTimerStillRunning(settled, 'a', NOW + 60_000)).toBe(false);
    const restarted = started(settled, 'a', 60, NOW + 90_000).timers;
    expect(isTimerStillRunning(restarted, 'a', NOW + 60_000)).toBe(false);
  });
});

describe('runningCookTimers', () => {
  it('lists running timers, soonest first', () => {
    let timers = started({}, 'long', 600).timers;
    timers = started(timers, 'short', 60).timers;
    timers = started(timers, 'gone', 1).timers;
    timers = settleCookTimers(timers, NOW + 1_000).timers;
    expect(runningCookTimers(timers).map((t) => t.id)).toEqual(['short', 'long']);
  });
});

describe('formatting', () => {
  it('formats a countdown clock', () => {
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(5)).toBe('0:05');
    expect(formatClock(581)).toBe('9:41');
    expect(formatClock(3903)).toBe('1:05:03');
    expect(formatClock(-3)).toBe('0:00');
  });

  it('formats a duration label', () => {
    expect(formatDurationLabel(30)).toBe('30 sec');
    expect(formatDurationLabel(600)).toBe('10 min');
    expect(formatDurationLabel(3600)).toBe('1 h');
    expect(formatDurationLabel(5400)).toBe('1 h 30 min');
    expect(formatDurationLabel(90)).toBe('1 min 30 sec');
  });
});
