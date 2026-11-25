import { act, render } from '@testing-library/react-native';
import React from 'react';
import { AppState, type AppStateStatus } from 'react-native';

import { AnalyticsBootstrap } from '@/app/providers/AnalyticsBootstrap';

const mockSetIdentity = jest.fn();
const mockFlush = jest.fn(async () => undefined);
const mockTrack = jest.fn();
let mockAuth: { userId: string | undefined; isLoading: boolean };
let mockConsent: boolean | undefined;

jest.mock('@/shared/analytics/analytics', () => ({
  analyticsQueue: {
    setIdentity: (...args: unknown[]) => mockSetIdentity(...args),
    flush: () => mockFlush(),
  },
  track: (...args: unknown[]) => mockTrack(...args),
}));
jest.mock('@/features/auth/hooks/useAuthSession', () => ({
  useAuthSession: () => mockAuth,
}));
jest.mock('@/shared/analytics/useAnalyticsConsent', () => ({
  useAnalyticsConsent: () => ({ consent: mockConsent }),
}));

let appStateListener: ((state: AppStateStatus) => void) | null = null;

describe('AnalyticsBootstrap', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAuth = { userId: 'user-1', isLoading: false };
    mockConsent = undefined;
    appStateListener = null;
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
      appStateListener = listener as (state: AppStateStatus) => void;
      return { remove: jest.fn() } as ReturnType<typeof AppState.addEventListener>;
    });
  });

  test('keeps the queue off until consent is known to be on', async () => {
    await render(<AnalyticsBootstrap />);
    expect(mockSetIdentity).toHaveBeenLastCalledWith('user-1', false);
    expect(mockTrack).not.toHaveBeenCalled();
  });

  test('turns the queue on for an opted-in account and records one app_open', async () => {
    mockConsent = true;
    const view = await render(<AnalyticsBootstrap />);
    await view.rerender(<AnalyticsBootstrap />);
    expect(mockSetIdentity).toHaveBeenLastCalledWith('user-1', true);
    expect(mockTrack.mock.calls).toEqual([[{ name: 'app_open', props: {} }]]);
  });

  test('flushes on background and records app_open when the app returns', async () => {
    mockConsent = true;
    await render(<AnalyticsBootstrap />);
    await act(async () => appStateListener?.('background'));
    expect(mockFlush).toHaveBeenCalled();
    await act(async () => appStateListener?.('active'));
    expect(mockTrack).toHaveBeenCalledTimes(2);
  });

  test('switches the queue to the next account', async () => {
    mockConsent = true;
    const view = await render(<AnalyticsBootstrap />);
    mockAuth = { userId: 'user-2', isLoading: false };
    mockConsent = false;
    await view.rerender(<AnalyticsBootstrap />);
    expect(mockSetIdentity).toHaveBeenLastCalledWith('user-2', false);
  });

  test('records app_open again after signing out and back in', async () => {
    mockConsent = true;
    const view = await render(<AnalyticsBootstrap />);
    mockAuth = { userId: undefined, isLoading: false };
    await view.rerender(<AnalyticsBootstrap />);
    mockAuth = { userId: 'user-1', isLoading: false };
    await view.rerender(<AnalyticsBootstrap />);
    expect(mockTrack).toHaveBeenCalledTimes(2);
  });

  test('stays off while auth is loading', async () => {
    mockAuth = { userId: 'user-1', isLoading: true };
    mockConsent = true;
    await render(<AnalyticsBootstrap />);
    expect(mockSetIdentity).toHaveBeenLastCalledWith(null, false);
    expect(mockTrack).not.toHaveBeenCalled();
  });
});
