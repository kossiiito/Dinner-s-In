import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import React from 'react';
import { Linking, Platform } from 'react-native';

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
  restorePurchases: jest.fn(),
};

let mockService: unknown = mockBilling;

const mockEnv = { termsUrl: '', privacyUrl: '' };

jest.mock('@/services/billing', () => ({ getBillingService: () => mockService }));
jest.mock('@/shared/platform/expoRuntime', () => ({ isExpoGo: () => false }));
jest.mock('@/shared/api/env', () => ({
  getRevenueCatApiKey: () => 'test_rc_key',
  get env() {
    return mockEnv;
  },
}));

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
    expect(screen.getByText(bg.paywall.premiumActive)).toBeTruthy();
  });
});

describe('PaywallScreen plan hero', () => {
  const freeLine = `${bg.paywall.subtitle} ${bg.paywall.free}`;

  beforeEach(() => {
    mockBilling.getPlanTier.mockReset().mockResolvedValue('free');
    mockBilling.getSubscriptionPrices.mockReset().mockResolvedValue(storePrices);
  });

  test('states an active Premium plan once, in the pill', async () => {
    mockBilling.getPlanTier.mockResolvedValue('premium');

    await renderWithTheme(<PaywallScreen {...props} />);

    expect(await screen.findByText(bg.paywall.premiumActive)).toBeTruthy();
    expect(screen.getByText(bg.paywall.subtitlePremium)).toBeTruthy();
    expect(screen.queryByText(/Current plan/)).toBeNull();
    expect(screen.queryByText(/⭐/)).toBeNull();
  });

  test('keeps the current plan line and shows no pill on the free tier', async () => {
    await renderWithTheme(<PaywallScreen {...props} />);

    expect(await screen.findByText(`${bg.paywall.monthlyPrefix} — $7.50`)).toBeTruthy();
    expect(screen.getByText(freeLine)).toBeTruthy();
    expect(screen.queryByText(bg.paywall.premiumActive)).toBeNull();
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

describe('PaywallScreen store disclosures', () => {
  const termsUrl = 'https://example.test/terms';
  const privacyUrl = 'https://example.test/privacy';

  beforeEach(() => {
    mockEnv.termsUrl = termsUrl;
    mockEnv.privacyUrl = privacyUrl;
    mockBilling.getPlanTier.mockReset().mockResolvedValue('free');
    mockBilling.getSubscriptionPrices.mockReset().mockResolvedValue(storePrices);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    mockEnv.termsUrl = '';
    mockEnv.privacyUrl = '';
  });

  test.each([
    ['ios', 'Apple Account', 'Google Play'],
    ['android', 'Google Play', 'Apple'],
  ] as const)('discloses auto-renewal for %s', async (os, store, otherStore) => {
    jest.replaceProperty(Platform, 'OS', os);

    await renderWithTheme(<PaywallScreen {...props} />);

    const text = screen.getByTestId('paywall-disclosure').props.children as string;
    expect(text).toContain(store);
    expect(text).not.toContain(otherStore);
    expect(text).toContain('confirm the purchase');
    expect(text).toContain('renews automatically unless cancelled at least 24 hours before');
    expect(text).toMatch(/Manage or cancel it in your .+ subscription settings/);
  });

  test.each([
    ['terms', bg.paywall.terms, termsUrl],
    ['privacy', bg.paywall.privacy, privacyUrl],
  ])('opens the %s link', async (_name, label, url) => {
    // Already a jest.fn in the preset, so restoring the spy does not reset its calls.
    const openURL = jest.spyOn(Linking, 'openURL').mockClear().mockResolvedValue(undefined);

    await renderWithTheme(<PaywallScreen {...props} />);
    await fireEvent.press(screen.getByRole('link', { name: label }));

    expect(openURL).toHaveBeenCalledTimes(1);
    expect(openURL).toHaveBeenCalledWith(url);
  });

  test.each([
    ['termsUrl', bg.paywall.terms, bg.paywall.privacy],
    ['privacyUrl', bg.paywall.privacy, bg.paywall.terms],
  ] as const)('hides only the link whose %s is empty', async (key, hidden, shown) => {
    mockEnv[key] = '';

    await renderWithTheme(<PaywallScreen {...props} />);

    expect(screen.queryByRole('link', { name: hidden })).toBeNull();
    expect(screen.getByRole('link', { name: shown })).toBeTruthy();
  });
});

describe('PaywallScreen restore', () => {
  const restoreButton = () => screen.getByRole('button', { name: bg.paywall.restore });

  beforeEach(() => {
    resetDialogStateForTests();
    mockBilling.getPlanTier.mockReset().mockResolvedValue('free');
    mockBilling.getSubscriptionPrices.mockReset().mockResolvedValue(storePrices);
    mockBilling.purchasePackage.mockReset().mockResolvedValue(undefined);
    mockBilling.restorePurchases.mockReset().mockResolvedValue(undefined);
  });

  test('restores and shows the new tier', async () => {
    await renderWithTheme(<PaywallScreen {...props} />);
    await screen.findByText(`${bg.paywall.monthlyPrefix} — $7.50`);
    mockBilling.getPlanTier.mockResolvedValue('premium');

    await fireEvent.press(restoreButton());

    expect(mockBilling.restorePurchases).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(bg.paywall.premiumActive)).toBeTruthy();
  });

  test('is blocked while a purchase runs', async () => {
    mockBilling.purchasePackage.mockReturnValue(new Promise(() => {}));
    await renderWithTheme(<PaywallScreen {...props} />);

    await fireEvent.press(await screen.findByText(bg.paywall.subscribeMonthly));
    await fireEvent.press(restoreButton());

    expect(restoreButton()).toBeDisabled();
    expect(mockBilling.restorePurchases).not.toHaveBeenCalled();
  });

  test('blocks a second restore and purchases while it runs', async () => {
    mockBilling.restorePurchases.mockReturnValue(new Promise(() => {}));
    await renderWithTheme(<PaywallScreen {...props} />);

    await fireEvent.press(restoreButton());
    const running = screen.getByRole('button', { name: bg.paywall.restoring });
    await fireEvent.press(running);
    await fireEvent.press(screen.getByText(bg.paywall.subscribeMonthly));
    await fireEvent.press(screen.getByText(bg.paywall.subscribeYearly));

    expect(running).toBeDisabled();
    expect(mockBilling.restorePurchases).toHaveBeenCalledTimes(1);
    expect(mockBilling.purchasePackage).not.toHaveBeenCalled();
  });

  test('reports a failed restore and allows another try', async () => {
    mockBilling.restorePurchases.mockRejectedValue(new Error('store down'));
    await renderWithTheme(<PaywallScreen {...props} />);

    await fireEvent.press(restoreButton());

    await waitFor(() => expect(getDialogSnapshot().current?.message).toBe(bg.common.error));
    expect(getDialogSnapshot().current?.title).toBe(bg.settings.restore);
    expect(restoreButton()).not.toBeDisabled();
    expect(screen.queryByText(bg.paywall.premiumActive)).toBeNull();
  });
});
