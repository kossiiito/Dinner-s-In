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

  describe('sign-out', () => {
    async function signedInPremium() {
      purchasesMock.getCustomerInfo.mockResolvedValue(customerInfoWithTier('premium'));
      const adapter = new RevenueCatBillingAdapter();
      const onTierChange = jest.fn();
      adapter.subscribeToTierChanges(onTierChange);
      await adapter.configure('user-1');
      onTierChange.mockClear();
      return { adapter, onTierChange };
    }

    test('logs the SDK out, drops to free and notifies listeners', async () => {
      const { adapter, onTierChange } = await signedInPremium();
      purchasesMock.getCustomerInfo.mockResolvedValue(customerInfoWithTier('free'));

      await adapter.configure(undefined);

      expect(purchasesMock.logOut).toHaveBeenCalledTimes(1);
      expect(onTierChange).toHaveBeenCalled();
      expect(await adapter.getPlanTier()).toBe('free');
    });

    test('treats the "already anonymous" SDK error as signed out', async () => {
      const { adapter } = await signedInPremium();
      purchasesMock.logOut.mockRejectedValue(
        Object.assign(new Error('LogOut was called but the current user is anonymous.'), { code: '22' }),
      );
      purchasesMock.getCustomerInfo.mockResolvedValue(customerInfoWithTier('free'));

      await expect(adapter.configure(undefined)).resolves.toBeUndefined();

      expect(await adapter.getPlanTier()).toBe('free');
    });

    test('drops to free even when logOut fails offline', async () => {
      const { adapter, onTierChange } = await signedInPremium();
      purchasesMock.logOut.mockRejectedValue(Object.assign(new Error('offline'), { code: '10' }));
      // The SDK still holds the previous user's cached entitlement.
      purchasesMock.getCustomerInfo.mockResolvedValue(customerInfoWithTier('premium'));

      await expect(adapter.configure(undefined)).resolves.toBeUndefined();

      expect(onTierChange).toHaveBeenCalled();
      expect(await adapter.getPlanTier()).toBe('free');
    });

    test('a different user signing in afterwards gets their own tier', async () => {
      const { adapter } = await signedInPremium();
      purchasesMock.getCustomerInfo.mockResolvedValue(customerInfoWithTier('free'));

      await adapter.configure(undefined);
      await adapter.configure('user-2');

      expect(purchasesMock.logIn).toHaveBeenLastCalledWith('user-2');
      expect(await adapter.getPlanTier()).toBe('free');
    });

    test('the next user stays free while logIn is still switching the SDK', async () => {
      const { adapter } = await signedInPremium();
      purchasesMock.logOut.mockRejectedValue(Object.assign(new Error('offline'), { code: '10' }));
      await adapter.configure(undefined);

      let finishLogIn: () => void = () => undefined;
      purchasesMock.logIn.mockImplementation(
        () =>
          new Promise((resolve) => {
            finishLogIn = () => resolve({ customerInfo: customerInfoWithTier('free') });
          }),
      );
      // The SDK still reports user-1's cached premium until logIn resolves.
      purchasesMock.getCustomerInfo.mockResolvedValue(customerInfoWithTier('premium'));
      const switching = adapter.configure('user-2');

      expect(await adapter.getPlanTier()).toBe('free');
      purchasesMock.getCustomerInfo.mockResolvedValue(customerInfoWithTier('free'));
      finishLogIn();
      await switching;
      expect(await adapter.getPlanTier()).toBe('free');
    });

    describe('a late logIn of a previous account', () => {
      function deferLogIn(): () => void {
        let finish: () => void = () => undefined;
        purchasesMock.logIn.mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              finish = () => resolve({ customerInfo: customerInfoWithTier('premium') });
            }),
        );
        return () => finish();
      }

      async function startUser1LogIn() {
        const adapter = new RevenueCatBillingAdapter();
        await adapter.configure('user-1');
        await adapter.configure(undefined);
        const finishUser1 = deferLogIn();
        const user1 = adapter.configure('user-1');
        return { adapter, finishUser1, user1 };
      }

      test('is ignored after the newer account switch failed', async () => {
        const { adapter, finishUser1, user1 } = await startUser1LogIn();
        purchasesMock.logIn.mockRejectedValueOnce(Object.assign(new Error('offline'), { code: '10' }));
        await adapter.configure('user-2');

        // The SDK is now on user-1, who has premium.
        purchasesMock.getCustomerInfo.mockResolvedValue(customerInfoWithTier('premium'));
        finishUser1();
        await user1;

        expect(await adapter.getPlanTier()).toBe('free');
      });

      test('is ignored after sign-out', async () => {
        const { adapter, finishUser1, user1 } = await startUser1LogIn();
        await adapter.configure(undefined);

        purchasesMock.getCustomerInfo.mockResolvedValue(customerInfoWithTier('premium'));
        finishUser1();
        await user1;

        expect(await adapter.getPlanTier()).toBe('free');
      });

      test('does not apply its customer info after the newer user signed in', async () => {
        const { adapter, finishUser1, user1 } = await startUser1LogIn();
        const onTierChange = jest.fn();
        adapter.subscribeToTierChanges(onTierChange);
        finishUser1();
        let finishUser1Info: () => void = () => undefined;
        purchasesMock.getCustomerInfo.mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              finishUser1Info = () => resolve(customerInfoWithTier('premium'));
            }),
        );
        const infoCallsBefore = purchasesMock.getCustomerInfo.mock.calls.length;
        // Let user-1's logIn settle so its customer-info request is in flight.
        await new Promise((resolve) => setImmediate(resolve));
        expect(purchasesMock.getCustomerInfo.mock.calls.length).toBe(infoCallsBefore + 1);
        await adapter.configure('user-2');

        finishUser1Info();
        await user1;

        expect(onTierChange).not.toHaveBeenCalled();
        expect(await adapter.getPlanTier()).toBe('free');
      });
    });

    test('ignores a startup setup that finishes after sign-out', async () => {
      let finishSetup: () => void = () => undefined;
      purchasesMock.configure.mockImplementationOnce(
        () =>
          new Promise<undefined>((resolve) => {
            finishSetup = () => resolve(undefined);
          }),
      );
      const adapter = new RevenueCatBillingAdapter();
      const startup = adapter.configure('user-1');
      await new Promise((resolve) => setImmediate(resolve));
      await adapter.configure(undefined);

      purchasesMock.getCustomerInfo.mockResolvedValue(customerInfoWithTier('premium'));
      finishSetup();
      await startup;

      expect(await adapter.getPlanTier()).toBe('free');
    });

    test('does not call logOut when the app starts signed out', async () => {
      const adapter = new RevenueCatBillingAdapter();

      await adapter.configure(undefined);

      expect(purchasesMock.configure).toHaveBeenCalledWith({ apiKey: 'test_rc_key', appUserID: undefined });
      expect(purchasesMock.logOut).not.toHaveBeenCalled();
      expect(await adapter.getPlanTier()).toBe('free');
    });
  });

  describe('purchase and restore identity', () => {
    const actions = [
      ['purchase', (adapter: RevenueCatBillingAdapter) => adapter.purchasePackage('monthly')],
      ['restore', (adapter: RevenueCatBillingAdapter) => adapter.restorePurchases()],
    ] as const;
    const refusal = { name: 'BillingIdentityError' };
    const offline = () => Object.assign(new Error('offline'), { code: '10' });

    beforeEach(() => {
      purchasesMock.getOfferings.mockResolvedValue(monthlyOfferings());
    });

    function expectStoreUntouched() {
      expect(purchasesMock.purchasePackage).not.toHaveBeenCalled();
      expect(purchasesMock.restorePurchases).not.toHaveBeenCalled();
    }

    describe.each(actions)('%s', (_name, act) => {
      test('goes through when the SDK is on the signed-in user', async () => {
        const adapter = new RevenueCatBillingAdapter();
        await adapter.configure('user-1');

        await act(adapter);

        expect(
          purchasesMock.purchasePackage.mock.calls.length +
            purchasesMock.restorePurchases.mock.calls.length,
        ).toBe(1);
      });

      test('refuses when the account switch failed and the SDK kept the previous user', async () => {
        const adapter = new RevenueCatBillingAdapter();
        await adapter.configure('user-1');
        purchasesMock.logOut.mockRejectedValue(offline());
        await adapter.configure(undefined);
        purchasesMock.logIn.mockRejectedValue(offline());
        await adapter.configure('user-2');

        await expect(act(adapter)).rejects.toMatchObject(refusal);
        expectStoreUntouched();
      });

      test('refuses when the last logIn failed even if the id still matches', async () => {
        const adapter = new RevenueCatBillingAdapter();
        await adapter.configure('user-1');
        purchasesMock.logIn.mockRejectedValue(offline());
        await adapter.configure('user-1');

        await expect(act(adapter)).rejects.toMatchObject(refusal);
        expectStoreUntouched();
      });

      test('refuses while logIn for the new user is still pending', async () => {
        const adapter = new RevenueCatBillingAdapter();
        await adapter.configure('user-1');
        purchasesMock.logIn.mockImplementationOnce(() => new Promise(() => undefined));
        void adapter.configure('user-2');

        await expect(act(adapter)).rejects.toMatchObject(refusal);
        expectStoreUntouched();
      });

      test('refuses when the SDK reports another app user', async () => {
        const adapter = new RevenueCatBillingAdapter();
        await adapter.configure('user-1');
        purchasesMock.getAppUserID.mockResolvedValue('$RCAnonymousID:abc');

        await expect(act(adapter)).rejects.toMatchObject(refusal);
        expectStoreUntouched();
      });

      test('refuses when configure failed', async () => {
        purchasesMock.configure.mockRejectedValue(offline());
        const adapter = new RevenueCatBillingAdapter();
        await adapter.configure('user-1');

        await expect(act(adapter)).rejects.toMatchObject(refusal);
        expectStoreUntouched();
      });

      test('refuses when signed out', async () => {
        const adapter = new RevenueCatBillingAdapter();
        await adapter.configure(undefined);

        await expect(act(adapter)).rejects.toMatchObject(refusal);
        expectStoreUntouched();
      });

      test('succeeds on the next attempt once logIn recovers', async () => {
        const adapter = new RevenueCatBillingAdapter();
        await adapter.configure('user-1');
        purchasesMock.getAppUserID.mockResolvedValue('user-2');
        purchasesMock.logIn.mockRejectedValueOnce(offline());
        await adapter.configure('user-2');

        // The refusal retries logIn, so the user's own retry can go through.
        await expect(act(adapter)).rejects.toMatchObject(refusal);
        await expect(act(adapter)).resolves.toBeUndefined();
        expect(purchasesMock.logIn).toHaveBeenLastCalledWith('user-2');
      });
    });
  });
});
