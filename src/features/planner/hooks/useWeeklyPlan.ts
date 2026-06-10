import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';

import { useAuthSession } from '@/features/auth/hooks/useAuthSession';
import { getSupabase } from '@/shared/api/supabase';

export const WEEK_DAYS = ['Пон', 'Вто', 'Сря', 'Чет', 'Пет', 'Съб', 'Нед'] as const;
export type WeekDay = (typeof WEEK_DAYS)[number];

export type DayPlan = { title: string };
export type WeekPlan = Record<WeekDay, DayPlan>;

const emptyPlan = (): WeekPlan =>
  Object.fromEntries(WEEK_DAYS.map((d) => [d, { title: '' }])) as WeekPlan;

function getWeekStart(): string {
  const now = new Date();
  const day = now.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  const monday = new Date(now);
  monday.setDate(now.getDate() + diff);
  monday.setHours(0, 0, 0, 0);
  return monday.toISOString().slice(0, 10);
}

export function useWeeklyPlan() {
  const { userId } = useAuthSession();
  const qc = useQueryClient();
  const weekStart = getWeekStart();
  const queryKey = ['weeklyPlan', userId ?? 'anonymous', weekStart];

  const [localPlan, setLocalPlan] = useState<WeekPlan>(emptyPlan);
  const [hydrated, setHydrated] = useState(false);

  const query = useQuery({
    queryKey,
    queryFn: async (): Promise<WeekPlan> => {
      if (!userId) return emptyPlan();
      const sb = getSupabase();
      const { data, error } = await sb
        .from('weekly_plans')
        .select('plan_json')
        .eq('user_id', userId)
        .eq('week_start', weekStart)
        .maybeSingle();
      if (error) throw error;
      const plan = (data?.plan_json as WeekPlan | undefined) ?? emptyPlan();
      return { ...emptyPlan(), ...plan };
    },
    enabled: Boolean(userId),
  });

  useEffect(() => {
    if (query.data && !hydrated) {
      setLocalPlan(query.data);
      setHydrated(true);
    }
  }, [query.data, hydrated]);

  const saveMutation = useMutation({
    mutationFn: async (plan: WeekPlan) => {
      if (!userId) throw new Error('Sign in required');
      const sb = getSupabase();
      const { data: existing } = await sb
        .from('weekly_plans')
        .select('id')
        .eq('user_id', userId)
        .eq('week_start', weekStart)
        .maybeSingle();

      const row = {
        user_id: userId,
        week_start: weekStart,
        plan_json: plan,
        updated_at: new Date().toISOString(),
      };

      if (existing?.id) {
        const { error } = await sb.from('weekly_plans').update(row).eq('id', existing.id);
        if (error) throw error;
      } else {
        const { error } = await sb.from('weekly_plans').insert(row);
        if (error) throw error;
      }
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey }),
  });

  const updateDay = useCallback((day: WeekDay, title: string) => {
    setLocalPlan((prev) => ({ ...prev, [day]: { title } }));
  }, []);

  const savePlan = useCallback(async () => {
    await saveMutation.mutateAsync(localPlan);
  }, [localPlan, saveMutation]);

  return {
    plan: localPlan,
    weekStart,
    userId,
    isLoading: query.isLoading,
    isSaving: saveMutation.isPending,
    lastSaved: saveMutation.isSuccess,
    updateDay,
    savePlan,
  };
}
