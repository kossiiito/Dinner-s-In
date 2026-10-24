import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  clearPasswordRecoveryPending,
  createSessionFromUrl,
  isPasswordRecoveryPending,
} from '@/features/auth/hooks/useAuthActions';
import {
  classifyAuthCallback,
  OAUTH_FLOW_TTL_MS,
  PENDING_AUTH_FLOW_KEY,
  RECOVERY_FLOW_TTL_MS,
  savePendingAuthFlow,
  type PendingAuthFlow,
  type PendingAuthFlowKind,
} from '@/features/auth/pendingAuthFlow';

const REDIRECT = 'cookingassistant://auth/callback';

const mockAuthDouble = {
  exchangeCodeForSession: jest.fn(async () => ({ error: null })),
  setSession: jest.fn(async () => ({ error: null })),
};

jest.mock('@/shared/api/supabase', () => ({
  getSupabase: () => ({ auth: mockAuthDouble }),
  getSupabaseConfigError: () => null,
  formatSupabaseNetworkError: (error: unknown) => (error instanceof Error ? error.message : String(error)),
}));

jest.mock('expo-web-browser', () => ({
  maybeCompleteAuthSession: jest.fn(),
  openAuthSessionAsync: jest.fn(),
}));

function flow(kind: PendingAuthFlowKind, startedAt: number): PendingAuthFlow {
  return { kind, redirectTo: REDIRECT, startedAt };
}

describe('classifyAuthCallback', () => {
  const now = 1_000_000;
  const pending = flow('oauth', now - 1_000);

  test('ignores a code when no flow is pending', () => {
    expect(classifyAuthCallback(`${REDIRECT}?code=abc`, null, now)).toEqual({
      action: 'ignore',
      clearPending: false,
    });
  });

  test('ignores implicit tokens in the hash and the query', () => {
    expect(classifyAuthCallback(`${REDIRECT}#access_token=x&refresh_token=y`, pending, now)).toEqual({
      action: 'ignore',
      clearPending: false,
    });
    expect(classifyAuthCallback(`${REDIRECT}?access_token=x&refresh_token=y`, pending, now)).toEqual({
      action: 'ignore',
      clearPending: false,
    });
  });

  test('ignores a different host that only mentions the callback in the query', () => {
    expect(
      classifyAuthCallback('cookingassistant://evil?next=auth/callback&code=abc', pending, now),
    ).toEqual({ action: 'ignore', clearPending: false });
  });

  test('expires an oauth flow after 11 minutes', () => {
    expect(classifyAuthCallback(`${REDIRECT}?code=abc`, flow('oauth', 0), 11 * 60 * 1000)).toEqual({
      action: 'ignore',
      clearPending: true,
    });
  });

  test('keeps recovery valid until the project OTP expiry', () => {
    expect(OAUTH_FLOW_TTL_MS).toBe(10 * 60 * 1000);
    expect(RECOVERY_FLOW_TTL_MS).toBe(3600 * 1000);
    const recovery = flow('recovery', 0);
    expect(classifyAuthCallback(`${REDIRECT}?code=abc`, recovery, RECOVERY_FLOW_TTL_MS - 1)).toEqual({
      action: 'exchange',
      code: 'abc',
      kind: 'recovery',
    });
    expect(classifyAuthCallback(`${REDIRECT}?code=abc`, recovery, RECOVERY_FLOW_TTL_MS)).toEqual({
      action: 'ignore',
      clearPending: true,
    });
  });

  test('rejects a provider error only when a flow is pending', () => {
    expect(classifyAuthCallback(`${REDIRECT}?error_description=Access+denied`, null, now)).toEqual({
      action: 'ignore',
      clearPending: false,
    });
    expect(classifyAuthCallback(`${REDIRECT}?error_description=Access+denied`, pending, now)).toEqual({
      action: 'reject',
      message: 'Access denied',
    });
  });
});

describe('createSessionFromUrl', () => {
  beforeEach(async () => {
    await AsyncStorage.removeItem(PENDING_AUTH_FLOW_KEY);
    clearPasswordRecoveryPending();
    mockAuthDouble.exchangeCodeForSession.mockReset();
    mockAuthDouble.exchangeCodeForSession.mockResolvedValue({ error: null });
    mockAuthDouble.setSession.mockReset();
  });

  test('does not exchange a code when no flow is pending', async () => {
    await createSessionFromUrl(`${REDIRECT}?code=abc`);

    expect(mockAuthDouble.exchangeCodeForSession).not.toHaveBeenCalled();
    expect(mockAuthDouble.setSession).not.toHaveBeenCalled();
  });

  test('does not call setSession for access tokens in the hash or the query', async () => {
    await savePendingAuthFlow(flow('oauth', Date.now()));

    await createSessionFromUrl(`${REDIRECT}#access_token=x&refresh_token=y`);
    await createSessionFromUrl(`${REDIRECT}?access_token=x&refresh_token=y`);

    expect(mockAuthDouble.setSession).not.toHaveBeenCalled();
    expect(mockAuthDouble.exchangeCodeForSession).not.toHaveBeenCalled();
  });

  test('ignores a lookalike callback on another host', async () => {
    await savePendingAuthFlow(flow('oauth', Date.now()));

    await createSessionFromUrl('cookingassistant://evil?next=auth/callback&code=abc');

    expect(mockAuthDouble.exchangeCodeForSession).not.toHaveBeenCalled();
    expect(mockAuthDouble.setSession).not.toHaveBeenCalled();
    expect(await AsyncStorage.getItem(PENDING_AUTH_FLOW_KEY)).toContain('"kind":"oauth"');
  });

  test('clears an oauth flow that is already 11 minutes old', async () => {
    await savePendingAuthFlow(flow('oauth', Date.now() - 11 * 60 * 1000));

    await createSessionFromUrl(`${REDIRECT}?code=abc`);

    expect(mockAuthDouble.exchangeCodeForSession).not.toHaveBeenCalled();
    expect(mockAuthDouble.setSession).not.toHaveBeenCalled();
    expect(await AsyncStorage.getItem(PENDING_AUTH_FLOW_KEY)).toBeNull();
  });

  test('exchanges a stored recovery flow after the module is reloaded', async () => {
    await savePendingAuthFlow(flow('recovery', Date.now()));

    let reloaded: typeof import('@/features/auth/hooks/useAuthActions') | undefined;
    jest.isolateModules(() => {
      reloaded = require('@/features/auth/hooks/useAuthActions') as typeof import('@/features/auth/hooks/useAuthActions');
    });

    await reloaded!.createSessionFromUrl(`${REDIRECT}?code=abc`);

    expect(mockAuthDouble.exchangeCodeForSession).toHaveBeenCalledTimes(1);
    expect(mockAuthDouble.exchangeCodeForSession).toHaveBeenCalledWith('abc');
    expect(mockAuthDouble.setSession).not.toHaveBeenCalled();
    expect(reloaded!.isPasswordRecoveryPending()).toBe(true);
  });

  test('exchanges the same url only once when it arrives twice in parallel', async () => {
    await savePendingAuthFlow(flow('oauth', Date.now()));
    mockAuthDouble.exchangeCodeForSession.mockImplementation(
      () => new Promise((resolve) => setTimeout(() => resolve({ error: null }), 30)),
    );
    const url = `${REDIRECT}?code=abc`;

    await Promise.all([createSessionFromUrl(url), createSessionFromUrl(url)]);

    expect(mockAuthDouble.exchangeCodeForSession).toHaveBeenCalledTimes(1);
    expect(mockAuthDouble.setSession).not.toHaveBeenCalled();
    expect(isPasswordRecoveryPending()).toBe(false);
    expect(await AsyncStorage.getItem(PENDING_AUTH_FLOW_KEY)).toBeNull();
  });

  test('rejects a provider error and clears the pending flow', async () => {
    await savePendingAuthFlow(flow('oauth', Date.now()));

    await expect(createSessionFromUrl(`${REDIRECT}?error_description=Access+denied`)).rejects.toThrow(
      'Access denied',
    );

    expect(mockAuthDouble.exchangeCodeForSession).not.toHaveBeenCalled();
    expect(mockAuthDouble.setSession).not.toHaveBeenCalled();
    expect(await AsyncStorage.getItem(PENDING_AUTH_FLOW_KEY)).toBeNull();
  });

  test('ignores a provider error when no flow is pending', async () => {
    await expect(createSessionFromUrl(`${REDIRECT}?error_description=Access+denied`)).resolves.toBeUndefined();

    expect(mockAuthDouble.exchangeCodeForSession).not.toHaveBeenCalled();
    expect(mockAuthDouble.setSession).not.toHaveBeenCalled();
  });
});
