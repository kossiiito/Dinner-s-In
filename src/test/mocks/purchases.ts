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
  getCustomerInfo: jest.fn(async () => customerInfoWithTier('free')),
  getOfferings: jest.fn(async () => ({ current: null, all: {} })),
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
  purchasesMock.getCustomerInfo.mockReset();
  purchasesMock.getCustomerInfo.mockResolvedValue(customerInfoWithTier('free'));
  purchasesMock.getOfferings.mockReset();
  purchasesMock.getOfferings.mockResolvedValue({ current: null, all: {} });
  purchasesMock.purchasePackage.mockReset();
  purchasesMock.purchasePackage.mockResolvedValue({ customerInfo: customerInfoWithTier('free') });
  purchasesMock.restorePurchases.mockReset();
  purchasesMock.restorePurchases.mockResolvedValue(customerInfoWithTier('free'));
  purchasesMock.addCustomerInfoUpdateListener.mockReset();
}
