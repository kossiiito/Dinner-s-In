import { act, renderHook } from '@testing-library/react-native';

import { requestAppleRevokeToken } from '@/features/auth/appleReauth';
import { useDeleteAccount } from '@/features/settings/hooks/useDeleteAccount';
import { bg } from '@/shared/i18n/strings';
import { getDialogSnapshot, resetDialogStateForTests } from '@/shared/ui/dialog/showAppDialog';

const mockInvoke = jest.fn();
const mockSignOut = jest.fn();
const mockClear = jest.fn();
let mockUser: { identities: { provider: string }[] };

jest.mock('@/features/auth/appleReauth', () => ({ requestAppleRevokeToken: jest.fn() }));
jest.mock('@/features/auth/hooks/useAuthSession', () => ({
  useAuthSession: () => ({ user: mockUser, userId: 'user-1', signOut: mockSignOut }),
}));
jest.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({ clear: mockClear }) }));
jest.mock('@/shared/api/supabase', () => ({
  getSupabase: () => ({ functions: { invoke: mockInvoke } }),
  getSupabaseConfigError: () => null,
  formatSupabaseNetworkError: (error: Error) => error.message,
}));

const reauth = jest.mocked(requestAppleRevokeToken);

async function renderDelete() {
  const { result } = await renderHook(() => useDeleteAccount());
  const press = async () => {
    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.deleteAccount();
    });
    return ok;
  };
  return { result, press };
}

const sentBody = () => mockInvoke.mock.calls[0][1].body;
const dialog = () => getDialogSnapshot().current;

describe('useDeleteAccount', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetDialogStateForTests();
    mockUser = { identities: [{ provider: 'google' }, { provider: 'apple' }] };
    mockInvoke.mockResolvedValue({ data: { success: true, apple_revoked: true }, error: null });
    mockSignOut.mockResolvedValue(null);
    reauth.mockResolvedValue({ status: 'token', token: 'apple-refresh' });
  });

  test('a non-Apple account is deleted as before, with no Apple step', async () => {
    mockUser = { identities: [{ provider: 'google' }, { provider: 'email' }] };
    mockInvoke.mockResolvedValue({ data: { success: true }, error: null });
    const { result, press } = await renderDelete();

    expect(await press()).toBe(true);

    expect(result.current.hasApple).toBe(false);
    expect(reauth).not.toHaveBeenCalled();
    expect(sentBody()).toEqual({});
    expect(mockClear).toHaveBeenCalled();
    expect(mockSignOut).toHaveBeenCalled();
    expect(dialog()).toBeNull();
  });

  test('an Apple account signs in again and sends the token', async () => {
    const { result, press } = await renderDelete();

    expect(await press()).toBe(true);

    expect(result.current.hasApple).toBe(true);
    expect(reauth).toHaveBeenCalledWith('user-1');
    expect(sentBody()).toEqual({ apple_refresh_token: 'apple-refresh' });
    expect(dialog()).toBeNull();
  });

  test('another Apple account deletes nothing', async () => {
    reauth.mockResolvedValue({ status: 'other_account' });
    const { result, press } = await renderDelete();

    expect(await press()).toBe(false);

    expect(result.current.error).toBe(bg.settings.deleteAppleOtherAccount);
    expect(result.current.appleUnavailable).toBe(false);
    expect(mockInvoke).not.toHaveBeenCalled();
    expect(mockSignOut).not.toHaveBeenCalled();
  });

  test('cancel or Apple failure deletes nothing until "Delete anyway", then shows the manual steps', async () => {
    reauth.mockResolvedValue({ status: 'unavailable' });
    mockInvoke.mockResolvedValue({ data: { success: true }, error: null });
    const { result, press } = await renderDelete();

    expect(await press()).toBe(false);
    expect(result.current.appleUnavailable).toBe(true);
    expect(result.current.isDeleting).toBe(false);
    expect(mockInvoke).not.toHaveBeenCalled();

    expect(await press()).toBe(true);
    expect(reauth).toHaveBeenCalledTimes(1);
    expect(sentBody()).toEqual({});
    expect(dialog()?.title).toBe(bg.settings.appleStillConnectedTitle);
    expect(dialog()?.message).toContain(bg.settings.appleRevokeSteps);
  });

  test('reopening the modal asks Apple again', async () => {
    reauth.mockResolvedValue({ status: 'unavailable' });
    const { result, press } = await renderDelete();
    await press();

    await act(async () => result.current.clearError());
    await press();

    expect(reauth).toHaveBeenCalledTimes(2);
    expect(mockInvoke).not.toHaveBeenCalled();
  });

  test.each([
    ['false', { success: true, apple_revoked: false }],
    ['missing (function not updated)', { success: true }],
  ])('apple_revoked %s after sending a token shows the manual steps', async (_name, data) => {
    mockInvoke.mockResolvedValue({ data, error: null });
    const { press } = await renderDelete();

    expect(await press()).toBe(true);

    expect(dialog()?.message).toContain(bg.settings.appleRevokeSteps);
    expect(mockSignOut).toHaveBeenCalled();
  });

  test('a failed deletion shows the error and no manual steps', async () => {
    mockInvoke.mockResolvedValue({ data: null, error: { message: 'server down' } });
    const { result, press } = await renderDelete();

    expect(await press()).toBe(false);

    expect(result.current.error).toBe('server down');
    expect(mockSignOut).not.toHaveBeenCalled();
    expect(dialog()).toBeNull();
  });

  test('a double tap deletes once', async () => {
    let finishSignIn: (value: { status: 'token'; token: string }) => void = () => undefined;
    reauth.mockReturnValue(new Promise((resolve) => (finishSignIn = resolve)));
    const { result } = await renderDelete();

    await act(async () => {
      const first = result.current.deleteAccount();
      const second = result.current.deleteAccount();
      finishSignIn({ status: 'token', token: 'apple-refresh' });
      await expect(second).resolves.toBe(false);
      await expect(first).resolves.toBe(true);
    });

    expect(reauth).toHaveBeenCalledTimes(1);
    expect(mockInvoke).toHaveBeenCalledTimes(1);
  });
});
