import { RevenueCatBillingAdapter } from './RevenueCatBillingAdapter.stub';
import type { BillingPort } from './types';

let singleton: BillingPort | null = null;

export function getBillingService(): BillingPort {
  if (!singleton) {
    singleton = new RevenueCatBillingAdapter();
  }
  return singleton;
}
