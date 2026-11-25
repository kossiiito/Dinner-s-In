import { render } from '@testing-library/react-native';
import React from 'react';

import { BillingBootstrap } from '@/app/providers/BillingBootstrap';

const mockConfigure = jest.fn(async (_userId?: string) => undefined);
let mockAuth: { userId: string | undefined; isLoading: boolean };

jest.mock('@/services/billing', () => ({
  getBillingService: () => ({ configure: mockConfigure }),
}));
jest.mock('@/features/auth/hooks/useAuthSession', () => ({
  useAuthSession: () => mockAuth,
}));

describe('BillingBootstrap', () => {
  beforeEach(() => {
    mockConfigure.mockClear();
    mockAuth = { userId: undefined, isLoading: true };
  });

  test('does not configure while auth is still loading', async () => {
    const view = await render(<BillingBootstrap />);
    // A restored session shows its user before loading finishes.
    mockAuth = { userId: 'user-1', isLoading: true };
    await view.rerender(<BillingBootstrap />);

    expect(mockConfigure).not.toHaveBeenCalled();
  });

  test('configures once, for the signed-in user, when auth resolves', async () => {
    const view = await render(<BillingBootstrap />);
    mockAuth = { userId: 'user-1', isLoading: false };
    await view.rerender(<BillingBootstrap />);
    await view.rerender(<BillingBootstrap />);

    expect(mockConfigure.mock.calls).toEqual([['user-1']]);
  });

  test('configures anonymously once auth resolves signed out, then follows sign-in', async () => {
    const view = await render(<BillingBootstrap />);
    mockAuth = { userId: undefined, isLoading: false };
    await view.rerender(<BillingBootstrap />);
    mockAuth = { userId: 'user-1', isLoading: false };
    await view.rerender(<BillingBootstrap />);

    expect(mockConfigure.mock.calls).toEqual([[undefined], ['user-1']]);
  });
});
