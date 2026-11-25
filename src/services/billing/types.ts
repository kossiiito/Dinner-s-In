import type { SubscriptionDisplayPrices } from '@/shared/billing/displayPricing';

export type PlanTier = 'free' | 'premium';

export type Entitlement = 'ai_generations' | 'recipe_unlocks' | 'planner_weeks' | 'shopping_ai';

export type SubscriptionStatus = 'active' | 'grace' | 'expired' | 'unknown';

/**
 * Purchase and restore refuse with this when the store SDK is not confirmed to be
 * on the signed-in user. Nothing reached the store, so retrying is safe.
 */
export class BillingIdentityError extends Error {
  constructor() {
    super('Billing account is not confirmed for the signed-in user');
    this.name = 'BillingIdentityError';
  }
}

export interface BillingPort {
  /** Initialize SDK (RevenueCat, etc.). Safe to call multiple times. */
  configure: (userId?: string) => Promise<void>;
  /** Present paywall UI or navigate client-side. */
  presentPaywall: () => Promise<void>;
  /** Restore purchases for App Store / Play compliance. */
  restorePurchases: () => Promise<void>;
  /** Purchase a subscription package by logical id. */
  purchasePackage: (packageId: 'monthly' | 'yearly') => Promise<void>;
  /** Localized price strings from the store when offerings are loaded. */
  getSubscriptionPrices: () => Promise<SubscriptionDisplayPrices | null>;
  /** Map SDK state to internal plan tier. */
  getPlanTier: () => Promise<PlanTier>;
  /** Remaining quota for an entitlement (server is source of truth for AI). */
  getCachedQuotas?: () => Promise<Partial<Record<Entitlement, number>>>;
}
