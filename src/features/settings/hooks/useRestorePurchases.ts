import { useCallback, useState } from 'react';

import { showBillingIdentityDialog } from '@/features/settings/showBillingIdentityDialog';
import { getBillingService, type PlanTier } from '@/services/billing';
import { BillingIdentityError } from '@/services/billing/types';
import { bg } from '@/shared/i18n/strings';
import { showAppDialog } from '@/shared/ui/dialog/showAppDialog';

export function useRestorePurchases(onTier: (tier: PlanTier) => void) {
  const [restoring, setRestoring] = useState(false);

  const restore = useCallback(async (): Promise<void> => {
    setRestoring(true);
    try {
      const billing = getBillingService();
      await billing.restorePurchases();
      onTier(await billing.getPlanTier());
    } catch (error) {
      if (error instanceof BillingIdentityError) {
        showBillingIdentityDialog(() => void restore());
      } else {
        showAppDialog({ title: bg.settings.restore, message: bg.common.error });
      }
    } finally {
      setRestoring(false);
    }
  }, [onTier]);

  return { restoring, restore };
}
