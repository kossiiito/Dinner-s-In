import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import React from 'react';

import { PaywallScreen } from '@/features/settings/screens/PaywallScreen';
import { RevenueCatBillingAdapter } from '@/services/billing/RevenueCatBillingAdapter';
import { BillingIdentityError } from '@/services/billing/types';
import { bg } from '@/shared/i18n/strings';
import {
  completeDialogAction,
  getDialogSnapshot,
  resetDialogStateForTests,
} from '@/shared/ui/dialog/showAppDialog';
import { customerInfoWithTier, purchasesMock } from '@/test/mocks/purchases';
import { renderWithTheme } from '@/test/renderWithTheme';

const mockBilling = {
  getPlanTier: jest.fn(),
  getSubscriptionPrices: jest.fn(),
  purchasePackage: jest.fn(),
};

let mockService: unknown = mockBilling;

jest.mock('@/services/billing', () => ({ getBillingService: () => mockService }));
jest.mock('@/shared/platform/expoRuntime', () => ({ isExpoGo: () => false }));
jest.mock('@/shared/api/env', () => ({ getRevenueCatApiKey: () => 'test_rc_key', env: {} }));

type Props = React.ComponentProps<typeof PaywallScreen>;

const props = {} as Props;

const storePrices = { monthly: '$7.50', yearly: '$75.00', yearlySavingsLabel: 'Save 17%' };

describe('PaywallScreen offerings load', () => {
  beforeEach(() => {
    mockBilling.getPlanTier.mockReset().mockResolvedValue('free');
    mockBilling.getSubscriptionPrices.mockReset().mockResolvedValue(storePrices);
  });

  test('shows an error with retry instead of loading forever', async () => {
    mockBilling.getSubscriptionPrices.mockRejectedValue(new Error('ConfigurationError'));

    await renderWithTheme(<PaywallScreen {...props} />);

    expect(await screen.findByText(bg.common.retry)).toBeTruthy();
    expect(screen.getByText(bg.common.loadErrorTitle)).toBeTruthy();
    expect(screen.queryByTestId('paywall-loading')).toBeNull();
    expect(screen.queryByText('ConfigurationError')).toBeNull();
  });

  test('retry loads the store prices and clears the error', async () => {
    mockBilling.getSubscriptionPrices.mockRejectedValueOnce(new Error('offline'));

    await renderWithTheme(<PaywallScreen {...props} />);
    await fireEvent.press(await screen.findByText(bg.common.retry));

    expect(await screen.findByText(`${bg.paywall.monthlyPrefix} — $7.50`)).toBeTruthy();
    expect(screen.queryByText(bg.common.retry)).toBeNull();
    expect(mockBilling.getSubscriptionPrices).toHaveBeenCalledTimes(2);
  });

  test('keeps the error and retry when the retry fails too', async () => {
    mockBilling.getSubscriptionPrices.mockRejectedValue(new Error('still down'));

    await renderWithTheme(<PaywallScreen {...props} />);
    await fireEvent.press(await screen.findByText(bg.common.retry));

    expect(await screen.findByText(bg.common.retry)).toBeTruthy();
    expect(mockBilling.getSubscriptionPrices).toHaveBeenCalledTimes(2);
  });
});

describe('PaywallScreen RevenueCat identity', () => {
  afterEach(() => {
    mockService = mockBilling;
  });

  test('opening and retrying never logs out or changes the signed-in user', async () => {
    purchasesMock.getCustomerInfo.mockResolvedValue(customerInfoWithTier('premium'));
    purchasesMock.getOfferings.mockRejectedValueOnce(new Error('offline'));
    const billing = new RevenueCatBillingAdapter();
    await billing.configure('user-1'); // BillingBootstrap does this at sign-in.
    mockService = billing;

    await renderWithTheme(<PaywallScreen {...props} />);
    await fireEvent.press(await screen.findByText(bg.common.retry));
    await waitFor(() => expect(purchasesMock.getOfferings).toHaveBeenCalledTimes(2));

    expect(purchasesMock.logOut).not.toHaveBeenCalled();
    expect(purchasesMock.logIn).not.toHaveBeenCalled();
    expect(purchasesMock.configure).toHaveBeenCalledTimes(1);
    expect(await billing.getPlanTier()).toBe('premium');
    expect(screen.getByText(`⭐ ${bg.paywall.premiumActive}`)).toBeTruthy();
  });
});

describe('PaywallScreen purchase refusal', () => {
  beforeEach(() => {
    resetDialogStateForTests();
    mockBilling.getPlanTier.mockReset().mockResolvedValue('free');
    mockBilling.getSubscriptionPrices.mockReset().mockResolvedValue(storePrices);
    mockBilling.purchasePackage.mockReset().mockResolvedValue(undefined);
  });

  test('explains an unconfirmed account and retries from the dialog', async () => {
    mockBilling.purchasePackage.mockRejectedValueOnce(new BillingIdentityError());
    await renderWithTheme(<PaywallScreen {...props} />);

    await fireEvent.press(await screen.findByText(bg.paywall.subscribeMonthly));
    await waitFor(() =>
      expect(getDialogSnapshot().current?.title).toBe(bg.paywall.accountNotConfirmedTitle),
    );
    expect(getDialogSnapshot().current?.message).toBe(bg.paywall.accountNotConfirmed);
    expect(screen.queryByText(new BillingIdentityError().message)).toBeNull();

    const retry = getDialogSnapshot().current?.actions.find((a) => a.label === bg.common.retry);
    await act(async () => {
      completeDialogAction(retry?.onPress);
    });

    expect(mockBilling.purchasePackage).toHaveBeenCalledTimes(2);
    expect(mockBilling.purchasePackage).toHaveBeenLastCalledWith('monthly');
  });
});
