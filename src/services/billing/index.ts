import { RevenueCatBillingAdapter } from './RevenueCatBillingAdapter';
import type { BillingPort } from './types';

let singleton: RevenueCatBillingAdapter | null = null;

export function getBillingService(): RevenueCatBillingAdapter {
  if (!singleton) {
    singleton = new RevenueCatBillingAdapter();
  }
  return singleton;
}

export type { BillingPort, PlanTier } from './types';
