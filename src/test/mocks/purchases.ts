type CustomerInfoStub = {
  entitlements: {
    active: Record<string, { isActive: boolean }>;
  };
};

export function customerInfoWithTier(tier: 'free' | 'premium'): CustomerInfoStub {
  return {
    entitlements: {
      active: tier === 'premium' ? { premium: { isActive: true } } : {},
    },
  };
}

export const INTRO_ELIGIBILITY_STATUS = {
  INTRO_ELIGIBILITY_STATUS_UNKNOWN: 0,
  INTRO_ELIGIBILITY_STATUS_INELIGIBLE: 1,
  INTRO_ELIGIBILITY_STATUS_ELIGIBLE: 2,
  INTRO_ELIGIBILITY_STATUS_NO_INTRO_OFFER_EXISTS: 3,
} as const;

export const LOG_LEVEL = {
  VERBOSE: 'VERBOSE',
  DEBUG: 'DEBUG',
  INFO: 'INFO',
  WARN: 'WARN',
  ERROR: 'ERROR',
} as const;

export const purchasesMock = {
  configure: jest.fn(async () => undefined),
  setLogLevel: jest.fn(async () => undefined),
  logIn: jest.fn(async () => ({ customerInfo: customerInfoWithTier('free') })),
  getAppUserID: jest.fn(async () => 'user-1'),
  logOut: jest.fn(async (): Promise<CustomerInfoStub> => customerInfoWithTier('free')),
  getCustomerInfo: jest.fn(async () => customerInfoWithTier('free')),
  getOfferings: jest.fn(
    async (): Promise<{ current: unknown; all: unknown }> => ({ current: null, all: {} }),
  ),
  checkTrialOrIntroductoryPriceEligibility: jest.fn(
    async (): Promise<Record<string, { status: number; description: string }>> => ({}),
  ),
  INTRO_ELIGIBILITY_STATUS,
  PURCHASES_ERROR_CODE: { LOG_OUT_ANONYMOUS_USER_ERROR: '22' },
  purchasePackage: jest.fn(async () => ({ customerInfo: customerInfoWithTier('free') })),
  restorePurchases: jest.fn(async () => customerInfoWithTier('free')),
  addCustomerInfoUpdateListener: jest.fn(),
};

export function resetPurchasesMock(): void {
  purchasesMock.configure.mockReset();
  purchasesMock.configure.mockResolvedValue(undefined);
  purchasesMock.setLogLevel.mockReset();
  purchasesMock.setLogLevel.mockResolvedValue(undefined);
  purchasesMock.logIn.mockReset();
  purchasesMock.logIn.mockResolvedValue({ customerInfo: customerInfoWithTier('free') });
  purchasesMock.logOut.mockReset();
  purchasesMock.logOut.mockResolvedValue(customerInfoWithTier('free'));
  purchasesMock.getAppUserID.mockReset();
  purchasesMock.getAppUserID.mockResolvedValue('user-1');
  purchasesMock.getCustomerInfo.mockReset();
  purchasesMock.getCustomerInfo.mockResolvedValue(customerInfoWithTier('free'));
  purchasesMock.getOfferings.mockReset();
  purchasesMock.getOfferings.mockResolvedValue({ current: null, all: {} });
  purchasesMock.checkTrialOrIntroductoryPriceEligibility.mockReset();
  purchasesMock.checkTrialOrIntroductoryPriceEligibility.mockResolvedValue({});
  purchasesMock.purchasePackage.mockReset();
  purchasesMock.purchasePackage.mockResolvedValue({ customerInfo: customerInfoWithTier('free') });
  purchasesMock.restorePurchases.mockReset();
  purchasesMock.restorePurchases.mockResolvedValue(customerInfoWithTier('free'));
  purchasesMock.addCustomerInfoUpdateListener.mockReset();
}
