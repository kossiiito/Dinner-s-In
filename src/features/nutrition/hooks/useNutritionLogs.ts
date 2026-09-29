import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useAuthSession } from '@/features/auth/hooks/useAuthSession';
import type { NutritionLogEntry } from '@/features/nutrition/types';
import { formatSupabaseNetworkError, getSupabase } from '@/shared/api/supabase';

/** Local (device) calendar date, so "today" matches what the user sees on screen, not UTC. */
export function getTodayDateString(): string {
  const now = new Date();
  const offsetMs = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offsetMs).toISOString().slice(0, 10);
}

type RemoteLogRow = {
  id: string;
  logged_date: string;
  source: 'favorite' | 'free_text';
  recipe_id: string | null;
  label: string;
  grams: number | null;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  created_at: string;
};

function fromRemoteRow(row: RemoteLogRow): NutritionLogEntry {
  return {
    id: row.id,
    loggedDate: row.logged_date,
    source: row.source,
    recipeId: row.recipe_id,
    label: row.label,
    grams: row.grams,
    calories: Number(row.calories),
    proteinG: Number(row.protein_g),
    carbsG: Number(row.carbs_g),
    fatG: Number(row.fat_g),
    createdAt: row.created_at,
  };
}

export type AddFavoriteLogInput = {
  recipeId?: string;
  label: string;
  grams: number;
  nutritionPer100g: { calories: number; protein_g: number; carbs_g: number; fat_g: number };
};

export type AddFreeTextLogInput = {
  label: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
};

export function useNutritionLogs() {
  const { userId } = useAuthSession();
  const qc = useQueryClient();
  const today = getTodayDateString();
  const queryKey = ['nutritionLogs', userId ?? 'anonymous', today];

  const query = useQuery({
    queryKey,
    queryFn: async (): Promise<NutritionLogEntry[]> => {
      if (!userId) return [];
      const sb = getSupabase();
      const { data, error } = await sb
        .from('nutrition_logs')
        .select('id, logged_date, source, recipe_id, label, grams, calories, protein_g, carbs_g, fat_g, created_at')
        .eq('user_id', userId)
        .eq('logged_date', today)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []).map(fromRemoteRow);
    },
    enabled: Boolean(userId),
  });

  const insertLog = async (row: Record<string, unknown>) => {
    if (!userId) throw new Error('Sign in required');
    try {
      const sb = getSupabase();
      const { error } = await sb.from('nutrition_logs').insert({ user_id: userId, logged_date: today, ...row });
      if (error) throw error;
    } catch (error) {
      throw new Error(formatSupabaseNetworkError(error));
    }
  };

  const addFavoriteMutation = useMutation({
    mutationFn: async (input: AddFavoriteLogInput) => {
      const ratio = input.grams / 100;
      await insertLog({
        source: 'favorite',
        recipe_id: input.recipeId ?? null,
        label: input.label,
        grams: input.grams,
        calories: Math.round(input.nutritionPer100g.calories * ratio),
        protein_g: Math.round(input.nutritionPer100g.protein_g * ratio * 10) / 10,
        carbs_g: Math.round(input.nutritionPer100g.carbs_g * ratio * 10) / 10,
        fat_g: Math.round(input.nutritionPer100g.fat_g * ratio * 10) / 10,
      });
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey }),
  });

  const addFreeTextMutation = useMutation({
    mutationFn: async (input: AddFreeTextLogInput) => {
      await insertLog({
        source: 'free_text',
        recipe_id: null,
        label: input.label,
        grams: null,
        calories: input.calories,
        protein_g: input.proteinG,
        carbs_g: input.carbsG,
        fat_g: input.fatG,
      });
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey }),
  });

  const removeMutation = useMutation({
    mutationFn: async (id: string) => {
      if (!userId) throw new Error('Sign in required');
      const sb = getSupabase();
      const { error } = await sb.from('nutrition_logs').delete().eq('id', id).eq('user_id', userId);
      if (error) throw error;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey }),
  });

  const logs = query.data ?? [];
  const totals = logs.reduce(
    (acc, log) => ({
      calories: acc.calories + log.calories,
      proteinG: acc.proteinG + log.proteinG,
      carbsG: acc.carbsG + log.carbsG,
      fatG: acc.fatG + log.fatG,
    }),
    { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 },
  );

  return {
    userId,
    today,
    logs,
    totals,
    isLoading: query.isLoading,
    addFromFavorite: (input: AddFavoriteLogInput) => addFavoriteMutation.mutateAsync(input),
    isAddingFromFavorite: addFavoriteMutation.isPending,
    addFreeText: (input: AddFreeTextLogInput) => addFreeTextMutation.mutateAsync(input),
    isAddingFreeText: addFreeTextMutation.isPending,
    removeLog: (id: string) => removeMutation.mutateAsync(id),
  };
}
