import type { AnalyticsEvent } from '../events';
import { createAnalyticsQueue } from '../analyticsQueue';

const open: AnalyticsEvent = { name: 'app_open', props: {} };
const view: AnalyticsEvent = { name: 'paywall_view', props: {} };

type Call = { userId: string; events: readonly AnalyticsEvent[] };

function recordingSender(outcomes: Array<'ok' | 'fail'> = []) {
  const calls: Call[] = [];
  const send = jest.fn(async (userId: string, events: readonly AnalyticsEvent[]) => {
    calls.push({ userId, events: [...events] });
    if (outcomes.shift() === 'fail') throw new Error('network');
  });
  return { calls, send };
}

describe('analytics queue', () => {
  it('sends nothing while consent is off', async () => {
    const { send } = recordingSender();
    const queue = createAnalyticsQueue({ send });
    queue.setIdentity('user-a', false);
    queue.track(open);
    await queue.flush();
    expect(send).not.toHaveBeenCalled();
  });

  it('sends nothing without a signed-in user', async () => {
    const { send } = recordingSender();
    const queue = createAnalyticsQueue({ send });
    queue.setIdentity(null, true);
    queue.track(open);
    await queue.flush();
    expect(send).not.toHaveBeenCalled();
  });

  it('flushes in batches of at most 20 for the current user', async () => {
    const { calls, send } = recordingSender();
    const queue = createAnalyticsQueue({ send, flushAt: 100 });
    queue.setIdentity('user-a', true);
    for (let i = 0; i < 25; i += 1) queue.track(open);
    await queue.flush();
    expect(calls.map((call) => call.events.length)).toEqual([20, 5]);
    expect(calls.every((call) => call.userId === 'user-a')).toBe(true);
  });

  it('flushes on its own at the size threshold', async () => {
    const { send } = recordingSender();
    const queue = createAnalyticsQueue({ send, flushAt: 3 });
    queue.setIdentity('user-a', true);
    queue.track(open);
    queue.track(open);
    expect(send).not.toHaveBeenCalled();
    queue.track(view);
    await queue.flush();
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][1]).toEqual([open, open, view]);
  });

  it('retries a failed batch once on the next flush', async () => {
    const { calls, send } = recordingSender(['fail', 'ok']);
    const queue = createAnalyticsQueue({ send });
    queue.setIdentity('user-a', true);
    queue.track(open);
    await queue.flush();
    await queue.flush();
    expect(calls).toHaveLength(2);
    expect(calls[1].events).toEqual([open]);
  });

  it('drops a batch quietly after its retry fails', async () => {
    const { send } = recordingSender(['fail', 'fail']);
    const queue = createAnalyticsQueue({ send });
    queue.setIdentity('user-a', true);
    queue.track(open);
    await expect(queue.flush()).resolves.toBeUndefined();
    await expect(queue.flush()).resolves.toBeUndefined();
    await queue.flush();
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('clears queued events when the account changes', async () => {
    const { calls, send } = recordingSender();
    const queue = createAnalyticsQueue({ send });
    queue.setIdentity('user-a', true);
    queue.track(open);
    queue.setIdentity('user-b', true);
    queue.track(view);
    await queue.flush();
    expect(calls).toEqual([{ userId: 'user-b', events: [view] }]);
  });

  it('clears queued events when consent is withdrawn', async () => {
    const { send } = recordingSender();
    const queue = createAnalyticsQueue({ send });
    queue.setIdentity('user-a', true);
    queue.track(open);
    queue.setIdentity('user-a', false);
    queue.setIdentity('user-a', true);
    await queue.flush();
    expect(send).not.toHaveBeenCalled();
  });

  it('does not requeue a failed batch into the next account', async () => {
    let rejectSend: (error: Error) => void = () => undefined;
    const send = jest.fn(
      (_userId: string, _events: readonly AnalyticsEvent[]) =>
        new Promise<void>((_resolve, reject) => {
          rejectSend = reject;
        }),
    );
    const queue = createAnalyticsQueue({ send });
    queue.setIdentity('user-a', true);
    queue.track(open);
    const inFlight = queue.flush();
    queue.setIdentity('user-b', true);
    rejectSend(new Error('network'));
    await inFlight;
    send.mockImplementation(async () => undefined);
    await queue.flush();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('runs one send at a time when flushes overlap', async () => {
    const { send } = recordingSender();
    const queue = createAnalyticsQueue({ send });
    queue.setIdentity('user-a', true);
    queue.track(open);
    await Promise.all([queue.flush(), queue.flush()]);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('keeps at most maxQueued events, dropping the oldest', async () => {
    const { calls, send } = recordingSender();
    const queue = createAnalyticsQueue({ send, flushAt: 100, maxQueued: 2 });
    queue.setIdentity('user-a', true);
    queue.track(open);
    queue.track(view);
    queue.track(view);
    await queue.flush();
    expect(calls[0].events).toEqual([view, view]);
  });
});
