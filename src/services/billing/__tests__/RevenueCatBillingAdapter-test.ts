import { customerInfoWithTier, purchasesMock } from '@/test/mocks/purchases';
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
