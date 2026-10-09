import { useQuery } from '@tanstack/react-query';

import { getSupabase } from '@/shared/api/supabase';

import { sofiaMonthStart, sofiaWeekStart, type ReceiptQuotaCounts } from '../utils/receiptQuota';

export function receiptQuotaQueryKey(userId: string | undefined) {
  return ['receipt-quota', userId ?? 'anonymous'] as const;
}

export function useReceiptQuota(userId: string | undefined) {
  return useQuery({
    queryKey: receiptQuotaQueryKey(userId),
    enabled: Boolean(userId),
    queryFn: async (): Promise<ReceiptQuotaCounts> => {
      if (!userId) return { weeklyUsed: 0, monthlyUsed: 0 };

      const sb = getSupabase();
      const monthStart = sofiaMonthStart(new Date()).toISOString();
      const { data, error } = await sb
        .from('receipt_scans')
        .select('created_at')
        .eq('user_id', userId)
        .gte('created_at', monthStart);

      if (error) throw error;

      const weekStart = sofiaWeekStart(new Date()).getTime();
      const rows = (data ?? []) as { created_at: string }[];
      return {
        monthlyUsed: rows.length,
        weeklyUsed: rows.filter((row) => new Date(row.created_at).getTime() >= weekStart).length,
      };
    },
  });
}
