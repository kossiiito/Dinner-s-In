import { fireEvent, screen } from '@testing-library/react-native';
import React from 'react';

import { PaywallScreen } from '@/features/settings/screens/PaywallScreen';
import { bg } from '@/shared/i18n/strings';
import { renderWithTheme } from '@/test/renderWithTheme';

const mockBilling = {
  configure: jest.fn(),
  getPlanTier: jest.fn(),
  getSubscriptionPrices: jest.fn(),
  purchasePackage: jest.fn(),
};

jest.mock('@/services/billing', () => ({ getBillingService: () => mockBilling }));

type Props = React.ComponentProps<typeof PaywallScreen>;

const props = {} as Props;

const storePrices = { monthly: '$7.50', yearly: '$75.00', yearlySavingsLabel: 'Save 17%' };

describe('PaywallScreen offerings load', () => {
  beforeEach(() => {
    mockBilling.configure.mockReset().mockResolvedValue(undefined);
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
