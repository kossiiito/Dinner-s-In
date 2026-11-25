import { act, renderHook } from '@testing-library/react-native';

import { useRestorePurchases } from '@/features/settings/hooks/useRestorePurchases';
import { BillingIdentityError } from '@/services/billing/types';
import { bg } from '@/shared/i18n/strings';
import {
  completeDialogAction,
  getDialogSnapshot,
  resetDialogStateForTests,
} from '@/shared/ui/dialog/showAppDialog';

const mockBilling = {
  restorePurchases: jest.fn(),
  getPlanTier: jest.fn(),
};

jest.mock('@/services/billing', () => ({ getBillingService: () => mockBilling }));

async function restoreOnce(onTier: (tier: string) => void) {
  const { result } = await renderHook(() => useRestorePurchases(onTier));
  await act(async () => {
    await result.current.restore().catch(() => undefined);
  });
  return result;
}

describe('useRestorePurchases', () => {
  beforeEach(() => {
    resetDialogStateForTests();
    mockBilling.restorePurchases.mockReset().mockResolvedValue(undefined);
    mockBilling.getPlanTier.mockReset().mockResolvedValue('premium');
  });

  test('reports the restored tier without a dialog', async () => {
    const onTier = jest.fn();

    await restoreOnce(onTier);

    expect(onTier).toHaveBeenCalledWith('premium');
    expect(getDialogSnapshot().current).toBeNull();
  });

  test('explains an unconfirmed account and retries from the dialog', async () => {
    mockBilling.restorePurchases.mockRejectedValueOnce(new BillingIdentityError());
    const onTier = jest.fn();

    const result = await restoreOnce(onTier);

    const dialog = getDialogSnapshot().current;
    expect(dialog?.title).toBe(bg.paywall.accountNotConfirmedTitle);
    expect(dialog?.message).toBe(bg.paywall.accountNotConfirmed);
    expect(result.current.restoring).toBe(false);

    const retry = dialog?.actions.find((action) => action.label === bg.common.retry);
    await act(async () => {
      completeDialogAction(retry?.onPress);
    });

    expect(mockBilling.restorePurchases).toHaveBeenCalledTimes(2);
    expect(onTier).toHaveBeenCalledWith('premium');
  });

  test('says so when restore fails for another reason', async () => {
    mockBilling.restorePurchases.mockRejectedValue(new Error('store offline'));

    await restoreOnce(jest.fn());

    expect(getDialogSnapshot().current?.message).toBe(bg.common.error);
  });
});
