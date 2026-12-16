import * as WebBrowser from 'expo-web-browser';

import { requestAppleRevokeToken } from '@/features/auth/appleReauth';
import { createSessionFromUrl } from '@/features/auth/hooks/useAuthActions';
import { PENDING_AUTH_FLOW_KEY, readPendingAuthFlow, savePendingAuthFlow } from '@/features/auth/pendingAuthFlow';
import { createClient } from '@/test/mocks/supabase';
import AsyncStorage from '@react-native-async-storage/async-storage';

const REDIRECT = 'cookingassistant://auth/callback';

jest.mock('expo-linking', () => ({ createURL: () => 'cookingassistant://auth/callback' }));
jest.mock('expo-web-browser', () => ({
  maybeCompleteAuthSession: jest.fn(),
  openAuthSessionAsync: jest.fn(),
}));

const isolatedAuth = {
  signInWithOAuth: jest.fn(),
  exchangeCodeForSession: jest.fn(),
  signOut: jest.fn(),
};
const mainAuth = { exchangeCodeForSession: jest.fn(), signOut: jest.fn() };
const openAuthSession = jest.mocked(WebBrowser.openAuthSessionAsync);
const createClientMock = createClient as unknown as jest.Mock;

type ClientOptions = { auth: { persistSession: boolean; storageKey: string; flowType: string; autoRefreshToken: boolean } };

function sessionFor(userId: string, token: string | null = 'apple-refresh') {
  return { data: { session: { user: { id: userId }, provider_refresh_token: token } }, error: null };
}

describe('requestAppleRevokeToken', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    await AsyncStorage.removeItem(PENDING_AUTH_FLOW_KEY);
    createClientMock.mockImplementation((_url: string, _key: string, options: ClientOptions) => ({
      auth: options.auth.persistSession ? mainAuth : isolatedAuth,
    }));
    isolatedAuth.signInWithOAuth.mockResolvedValue({ data: { url: 'https://auth.test/authorize' }, error: null });
    isolatedAuth.exchangeCodeForSession.mockResolvedValue(sessionFor('user-1'));
    isolatedAuth.signOut.mockResolvedValue({ error: null });
    mainAuth.exchangeCodeForSession.mockResolvedValue({ error: null });
    openAuthSession.mockResolvedValue({ type: 'success', url: `${REDIRECT}?code=abc` });
  });

  test('returns the token from a sign-in on a separate, non-persisting client', async () => {
    await expect(requestAppleRevokeToken('user-1')).resolves.toEqual({ status: 'token', token: 'apple-refresh' });

    const options = createClientMock.mock.calls[0][2] as ClientOptions;
    expect(options.auth).toMatchObject({ persistSession: false, autoRefreshToken: false, flowType: 'pkce' });
    expect(options.auth.storageKey).not.toMatch(/-auth-token$/);
    expect(isolatedAuth.signInWithOAuth).toHaveBeenCalledWith({
      provider: 'apple',
      options: { redirectTo: REDIRECT, skipBrowserRedirect: true },
    });
    expect(isolatedAuth.exchangeCodeForSession).toHaveBeenCalledWith('abc');
    expect(mainAuth.exchangeCodeForSession).not.toHaveBeenCalled();
    // The default scope is global and would end the session that has to call delete-account.
    expect(isolatedAuth.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(mainAuth.signOut).not.toHaveBeenCalled();
  });

  test('refuses a different user and hands out no token', async () => {
    isolatedAuth.exchangeCodeForSession.mockResolvedValue(sessionFor('someone-else'));

    await expect(requestAppleRevokeToken('user-1')).resolves.toEqual({ status: 'other_account' });
    expect(isolatedAuth.signOut).toHaveBeenCalledWith({ scope: 'local' });
  });

  test.each([
    ['the sheet is cancelled', () => openAuthSession.mockResolvedValue({ type: 'cancel' as WebBrowser.WebBrowserResultType.CANCEL })],
    ['no OAuth URL comes back', () => isolatedAuth.signInWithOAuth.mockResolvedValue({ data: { url: null }, error: new Error('down') })],
    ['Apple returns an error', () => openAuthSession.mockResolvedValue({ type: 'success', url: `${REDIRECT}?error_description=denied` })],
    ['the callback is another address', () => openAuthSession.mockResolvedValue({ type: 'success', url: 'cookingassistant://other?code=abc' })],
    ['the exchange fails', () => isolatedAuth.exchangeCodeForSession.mockResolvedValue({ data: { session: null }, error: new Error('bad') })],
    ['no provider token is returned', () => isolatedAuth.exchangeCodeForSession.mockResolvedValue(sessionFor('user-1', null))],
    ['the browser throws', () => openAuthSession.mockRejectedValue(new Error('no browser'))],
  ])('is unavailable when %s', async (_name, arrange) => {
    arrange();

    await expect(requestAppleRevokeToken('user-1')).resolves.toEqual({ status: 'unavailable' });
  });

  test('the app deep-link listener leaves the callback alone while it runs, then works again', async () => {
    // A password-reset link still pending shares the redirect address with this sign-in.
    await savePendingAuthFlow({ kind: 'recovery', redirectTo: REDIRECT, startedAt: Date.now() });
    openAuthSession.mockImplementation(async () => {
      await createSessionFromUrl(`${REDIRECT}?code=abc`);
      return { type: 'success', url: `${REDIRECT}?code=abc` };
    });

    await expect(requestAppleRevokeToken('user-1')).resolves.toMatchObject({ status: 'token' });

    expect(mainAuth.exchangeCodeForSession).not.toHaveBeenCalled();
    expect((await readPendingAuthFlow())?.kind).toBe('recovery');

    await createSessionFromUrl(`${REDIRECT}?code=recovery-code`);
    expect(mainAuth.exchangeCodeForSession).toHaveBeenCalledWith('recovery-code');
  });
});
