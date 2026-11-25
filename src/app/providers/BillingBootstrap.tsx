import { useEffect } from 'react';

import { useAuthSession } from '@/features/auth/hooks/useAuthSession';
import { getBillingService } from '@/services/billing';

export function BillingBootstrap() {
  const { userId, isLoading } = useAuthSession();

  useEffect(() => {
    // Until auth resolves, userId is not "signed out": configuring now would put
    // RevenueCat on an anonymous user first.
    if (isLoading) return;
    void getBillingService()
      .configure(userId)
      .catch((error: unknown) => {
        if (__DEV__) {
          console.warn('[billing] configure failed', error);
        }
      });
  }, [userId, isLoading]);

  return null;
}
