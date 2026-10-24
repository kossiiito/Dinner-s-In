import { PLAN_LIMITS } from '@/shared/constants/planLimits';
import { bg } from '@/shared/i18n/strings';

export type IllustrationPlanTier = 'free' | 'premium';

export function illustrationMonthlyLimit(tier: IllustrationPlanTier): number {
  return tier === 'premium'
    ? PLAN_LIMITS.premium.illustrationMonthly
    : PLAN_LIMITS.free.illustrationMonthly;
}

export function illustrationUsageLabel(tier: IllustrationPlanTier, used: number): string {
  const safeUsed = Number.isFinite(used) && used > 0 ? Math.floor(used) : 0;
  return bg.suggestions.illustrationQuotaUsed
    .replace('{used}', String(safeUsed))
    .replace('{limit}', String(illustrationMonthlyLimit(tier)));
}
