import { getBillingService } from '@/services/billing';
import type { PlanTier } from '@/services/billing/types';

export async function getPlanTier(): Promise<PlanTier> {
  return getBillingService().getPlanTier();
}

export function resolvePlanTierFromSubscription(
  status: string | null | undefined,
  expiresAt: string | null | undefined,
): PlanTier {
  if (!status) return 'free';
  const active = status === 'active' || status === 'grace';
  if (!active) return 'free';
  if (expiresAt && new Date(expiresAt).getTime() < Date.now()) return 'free';
  return 'premium';
}

export function isPremiumTier(tier: PlanTier): boolean {
  return tier === 'premium';
}
