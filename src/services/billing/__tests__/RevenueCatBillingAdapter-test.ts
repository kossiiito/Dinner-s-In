import { customerInfoWithTier, INTRO_ELIGIBILITY_STATUS, purchasesMock } from '@/test/mocks/purchases';
import { RevenueCatBillingAdapter } from '@/services/billing/RevenueCatBillingAdapter';

const mockIsExpoGo = jest.fn(() => false);
const mockApiKey = jest.fn(() => 'test_rc_key');

jest.mock('@/shared/platform/expoRuntime', () => ({
  isExpoGo: () => mockIsExpoGo(),
}));

jest.mock('@/shared/api/env', () => ({
  getRevenueCatApiKey: () => mockApiKey(),
  env: {},
}));

describe('RevenueCatBillingAdapter', () => {
  beforeEach(() => {
    mockIsExpoGo.mockReturnValue(false);
    mockApiKey.mockReturnValue('test_rc_key');
  });

  test('stays on the free tier in Expo Go without calling Purchases', async () => {
    mockIsExpoGo.mockReturnValue(true);
    const adapter = new RevenueCatBillingAdapter();

    await adapter.configure('user-1');

    expect(purchasesMock.configure).not.toHaveBeenCalled();
    expect(await adapter.getPlanTier()).toBe('free');
  });

  test('stays on the free tier when the public SDK key is missing', async () => {
    mockApiKey.mockReturnValue('');
    const adapter = new RevenueCatBillingAdapter();

    await adapter.configure('user-1');

    expect(purchasesMock.configure).not.toHaveBeenCalled();
    expect(await adapter.getPlanTier()).toBe('free');
  });

  test('reports premium when the premium entitlement is active', async () => {
    purchasesMock.getCustomerInfo.mockResolvedValue(customerInfoWithTier('premium'));
    const adapter = new RevenueCatBillingAdapter();

    await adapter.configure('user-1');

    expect(purchasesMock.configure).toHaveBeenCalledWith({
      apiKey: 'test_rc_key',
      appUserID: 'user-1',
    });
    expect(await adapter.getPlanTier()).toBe('premium');
  });

  test('reports free when customer info has no active premium entitlement', async () => {
    const adapter = new RevenueCatBillingAdapter();

    await adapter.configure('user-1');

    expect(await adapter.getPlanTier()).toBe('free');
  });

  test('falls back to free when customer info cannot be loaded', async () => {
    purchasesMock.getCustomerInfo.mockRejectedValue(new Error('offline'));
    const adapter = new RevenueCatBillingAdapter();

    await adapter.configure('user-1');

    expect(await adapter.getPlanTier()).toBe('free');
  });

  function monthlyOfferings() {
    return {
      current: {
        monthly: {
          product: {
            identifier: 'premium_monthly',
            price: 7.5,
            priceString: '$7.50',
            currencyCode: 'USD',
            introPrice: {
              price: 0,
              priceString: '$0.00',
              periodUnit: 'MONTH',
              periodNumberOfUnits: 1,
              cycles: 1,
            },
          },
        },
        annual: {
          product: {
            price: 75,
            priceString: '$75.00',
            currencyCode: 'USD',
            introPrice: null,
          },
        },
        availablePackages: [],
      },
      all: {},
    };
  }

  test('reads a one-month introductory price when the user is eligible', async () => {
    purchasesMock.getOfferings.mockResolvedValue(monthlyOfferings());
    purchasesMock.checkTrialOrIntroductoryPriceEligibility.mockResolvedValue({
      premium_monthly: {
        status: INTRO_ELIGIBILITY_STATUS.INTRO_ELIGIBILITY_STATUS_ELIGIBLE,
        description: 'eligible',
      },
    });
    const adapter = new RevenueCatBillingAdapter();

    await adapter.configure('user-1');
    const prices = await adapter.getSubscriptionPrices();

    expect(prices?.monthly).toBe('$7.50');
    expect(prices?.monthlyIntro).toEqual({ priceString: null });
  });

  test('hides the introductory price when the user is not eligible', async () => {
    purchasesMock.getOfferings.mockResolvedValue(monthlyOfferings());
    purchasesMock.checkTrialOrIntroductoryPriceEligibility.mockResolvedValue({
      premium_monthly: {
        status: INTRO_ELIGIBILITY_STATUS.INTRO_ELIGIBILITY_STATUS_INELIGIBLE,
        description: 'ineligible',
      },
    });
    const adapter = new RevenueCatBillingAdapter();

    await adapter.configure('user-1');
    const prices = await adapter.getSubscriptionPrices();

    expect(prices?.monthly).toBe('$7.50');
    expect(prices?.monthlyIntro).toBeUndefined();
  });

  test('updates listeners when a purchase webhook-style customer info event arrives', async () => {
    const adapter = new RevenueCatBillingAdapter();
    const onTierChange = jest.fn();
    adapter.subscribeToTierChanges(onTierChange);

    await adapter.configure('user-1');
    const onCustomerInfo = purchasesMock.addCustomerInfoUpdateListener.mock.calls[0]?.[0] as
      | ((info: ReturnType<typeof customerInfoWithTier>) => void)
      | undefined;

    onCustomerInfo?.(customerInfoWithTier('premium'));

    expect(onTierChange).toHaveBeenCalledTimes(1);
    purchasesMock.getCustomerInfo.mockResolvedValue(customerInfoWithTier('premium'));
    expect(await adapter.getPlanTier()).toBe('premium');
  });
});
