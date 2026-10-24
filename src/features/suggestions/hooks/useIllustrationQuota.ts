import { useQuery } from '@tanstack/react-query';

import { sofiaMonthStart } from '@/features/receipt/utils/receiptQuota';
import {
  illustrationUsageLabel,
  type IllustrationPlanTier,
} from '@/features/suggestions/utils/illustrationQuota';
import { getBillingService } from '@/services/billing';
import { getSupabase } from '@/shared/api/supabase';

export function illustrationQuotaQueryKey(userId: string | undefined) {
  return ['illustration-quota', userId ?? 'anonymous'] as const;
}

export function useIllustrationQuota(userId: string | undefined) {
  const tierQuery = useQuery({
    queryKey: ['illustration-plan-tier', userId ?? 'anonymous'],
    enabled: Boolean(userId),
    queryFn: () => getBillingService().getPlanTier(),
  });
  const countQuery = useQuery({
    queryKey: illustrationQuotaQueryKey(userId),
    enabled: Boolean(userId),
    queryFn: async (): Promise<number> => {
      if (!userId) return 0;
      const monthStart = sofiaMonthStart(new Date()).toISOString();
      const { data, error } = await getSupabase()
        .from('recipe_illustration_usage')
        .select('created_at')
        .eq('user_id', userId)
        .gte('created_at', monthStart);
      if (error) throw error;
      return (data ?? []).length;
    },
  });

  const tier: IllustrationPlanTier = tierQuery.data === 'premium' ? 'premium' : 'free';
  const label =
    userId && countQuery.data != null && tierQuery.data
      ? illustrationUsageLabel(tier, countQuery.data)
      : null;

  return { label, tier };
}
