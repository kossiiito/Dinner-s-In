import { act, renderHook } from '@testing-library/react-native';

import { resetColdStartSplashForTests, useColdStartSplash } from '@/app/navigation/useColdStartSplash';

async function renderSplash(initialReady = false) {
  return renderHook((isReady: boolean) => useColdStartSplash(isReady), {
    initialProps: initialReady,
  });
}

async function advance(ms: number) {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
}

describe('useColdStartSplash', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    resetColdStartSplashForTests();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('ready before 1.5 s keeps the fox until 1.5 s', async () => {
    const view = await renderSplash();
    await act(async () => view.result.current.onArtworkShown());
    await advance(200);
    await view.rerender(true);

    await advance(1299);
    expect(view.result.current.showSplash).toBe(true);
    await advance(1);
    expect(view.result.current.showSplash).toBe(false);
  });

  test('ready after 1.5 s adds no delay', async () => {
    const view = await renderSplash();
    await act(async () => view.result.current.onArtworkShown());
    await advance(4000);
    expect(view.result.current.showSplash).toBe(true);

    await view.rerender(true);
    expect(view.result.current.showSplash).toBe(false);
  });

  test('counts from when the artwork is on screen, and repeat reports do not restart it', async () => {
    const view = await renderSplash(true);
    expect(view.result.current.showSplash).toBe(true);

    await advance(500);
    await act(async () => view.result.current.onArtworkShown());
    await advance(1000);
    await act(async () => view.result.current.onArtworkShown());
    await advance(499);
    expect(view.result.current.showSplash).toBe(true);
    await advance(1);
    expect(view.result.current.showSplash).toBe(false);
  });

  test('releases the app even if the artwork never reports', async () => {
    const view = await renderSplash(true);

    await advance(2999);
    expect(view.result.current.showSplash).toBe(true);
    await advance(1);
    expect(view.result.current.showSplash).toBe(false);
  });

  test('adds no second delay on a later ready flip or a remount', async () => {
    const view = await renderSplash(true);
    await act(async () => view.result.current.onArtworkShown());
    await advance(1500);

    // Signing in reloads preferences, which flips ready off and on again.
    await view.rerender(false);
    expect(view.result.current.showSplash).toBe(true);
    await view.rerender(true);
    expect(view.result.current.showSplash).toBe(false);

    await view.unmount();
    const remounted = await renderSplash(true);
    expect(remounted.result.current.showSplash).toBe(false);
  });

  test('clears its timer on unmount, and the next mount still holds', async () => {
    const clearSpy = jest.spyOn(global, 'clearTimeout');
    const setSpy = jest.spyOn(global, 'setTimeout');
    const view = await renderSplash(true);
    await act(async () => view.result.current.onArtworkShown());
    const holdIndex = setSpy.mock.calls.map((call) => call[1]).lastIndexOf(1500);
    expect(holdIndex).toBeGreaterThanOrEqual(0);
    const holdTimer = setSpy.mock.results[holdIndex]?.value;

    await view.unmount();
    expect(clearSpy).toHaveBeenCalledWith(holdTimer);

    const remounted = await renderSplash(true);
    expect(remounted.result.current.showSplash).toBe(true);
    clearSpy.mockRestore();
    setSpy.mockRestore();
  });
});
