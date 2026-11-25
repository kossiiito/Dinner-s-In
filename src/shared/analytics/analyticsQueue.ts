import type { AnalyticsEvent } from './events';

export type AnalyticsSender = (userId: string, events: readonly AnalyticsEvent[]) => Promise<void>;

export type AnalyticsQueueOptions = {
  send: AnalyticsSender;
  /** Queue length that triggers a flush on its own. */
  flushAt?: number;
  /** Oldest events are dropped beyond this, so an offline session cannot grow memory. */
  maxQueued?: number;
};

export type AnalyticsQueue = {
  setIdentity: (userId: string | null, consent: boolean) => void;
  track: (event: AnalyticsEvent) => void;
  flush: () => Promise<void>;
};

/** Server cap per track_events call. */
const MAX_BATCH = 20;

type Pending = { event: AnalyticsEvent; retried: boolean };

/**
 * In-memory analytics queue. Nothing is persisted, so events never outlive the
 * process or cross accounts. A failed batch is retried once on the next flush
 * and then dropped; flush never throws, so analytics cannot break a screen.
 */
export function createAnalyticsQueue({ send, flushAt = 10, maxQueued = 100 }: AnalyticsQueueOptions): AnalyticsQueue {
  let userId: string | null = null;
  let consent = false;
  let queue: Pending[] = [];
  // Bumped whenever the queue is cleared, so a send that was in flight for the
  // previous account or consent state cannot requeue into the new one.
  let generation = 0;
  let inFlight: Promise<void> | null = null;

  const drain = async (): Promise<void> => {
    while (queue.length > 0 && userId && consent) {
      const owner = userId;
      const sentGeneration = generation;
      const batch = queue.splice(0, MAX_BATCH);
      try {
        await send(owner, batch.map((pending) => pending.event));
      } catch {
        if (sentGeneration !== generation) return;
        const retry = batch.filter((pending) => !pending.retried).map((pending) => ({ ...pending, retried: true }));
        queue = [...retry, ...queue].slice(-maxQueued);
        return;
      }
    }
  };

  const flush = (): Promise<void> => {
    if (!inFlight) {
      inFlight = drain().finally(() => {
        inFlight = null;
      });
    }
    return inFlight;
  };

  return {
    setIdentity(nextUserId, nextConsent) {
      if (nextUserId !== userId || !nextConsent) {
        queue = [];
        generation += 1;
      }
      userId = nextUserId;
      consent = nextConsent;
    },
    track(event) {
      if (!userId || !consent) return;
      queue.push({ event, retried: false });
      if (queue.length > maxQueued) queue.shift();
      if (queue.length >= flushAt) void flush();
    },
    flush,
  };
}
