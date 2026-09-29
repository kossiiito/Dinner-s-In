import type { SubscriptionDisplayPrices } from '@/shared/billing/displayPricing';

export type PlanTier = 'free' | 'premium';

export type Entitlement = 'ai_generations' | 'recipe_unlocks' | 'planner_weeks' | 'shopping_ai';

export type SubscriptionStatus = 'active' | 'grace' | 'expired' | 'unknown';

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
  /**
   * Redeem a promo/offer code. RevenueCat's mobile SDK does not expose native
   * code redemption, so this opens the platform store's redemption screen —
   * the user finishes redeeming there, then should restore purchases.
   */
  redeemPromoCode?: (code: string) => Promise<void>;
}
