export type PlanTier = 'free' | 'premium';

export type Entitlement = 'ai_generations' | 'recipe_unlocks' | 'planner_weeks' | 'shopping_ai';

export type SubscriptionStatus = 'active' | 'grace' | 'expired' | 'unknown';

export interface BillingPort {
  /** Initialize SDK (RevenueCat, etc.). Safe to call multiple times. */
  configure: () => Promise<void>;
  /** Present paywall UI or navigate client-side. */
  presentPaywall: () => Promise<void>;
  /** Restore purchases for App Store / Play compliance. */
  restorePurchases: () => Promise<void>;
  /** Map SDK state to internal plan tier. */
  getPlanTier: () => Promise<PlanTier>;
  /** Remaining quota for an entitlement (server is source of truth for AI). */
  getCachedQuotas?: () => Promise<Partial<Record<Entitlement, number>>>;
}
