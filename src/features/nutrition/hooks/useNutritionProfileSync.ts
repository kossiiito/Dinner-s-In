import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { useAuthSession } from '@/features/auth/hooks/useAuthSession';
import { useNutritionProfileStore } from '@/features/nutrition/state/nutritionProfileStore';
import type { ActivityLevel, MacroTargets, NutritionGoal, NutritionProfileInput, Sex } from '@/features/nutrition/types';
import { calculateMacroTargets } from '@/features/nutrition/utils/macroCalculator';
import { formatSupabaseNetworkError, getSupabase } from '@/shared/api/supabase';

type RemoteRow = {
  height_cm: number;
  weight_kg: number;
  sex: Sex;
  age: number;
  goal: NutritionGoal;
  activity_level: ActivityLevel;
  targets_json: MacroTargets | null;
};

function fromRemoteRow(row: RemoteRow): { profile: NutritionProfileInput; targets: MacroTargets } {
  const profile: NutritionProfileInput = {
    heightCm: Number(row.height_cm),
    weightKg: Number(row.weight_kg),
    sex: row.sex,
    age: Number(row.age),
    goal: row.goal,
    activityLevel: row.activity_level,
  };
  const targets = row.targets_json ?? calculateMacroTargets(profile);
  return { profile, targets };
}

export function useNutritionProfileSync() {
  const { userId } = useAuthSession();
  const qc = useQueryClient();
  const profile = useNutritionProfileStore((s) => s.profile);
  const targets = useNutritionProfileStore((s) => s.targets);
  const hydratedFromRemote = useNutritionProfileStore((s) => s.hydratedFromRemote);
  const setProfile = useNutritionProfileStore((s) => s.setProfile);
  const setHydratedFromRemote = useNutritionProfileStore((s) => s.setHydratedFromRemote);

  const query = useQuery({
    queryKey: ['nutritionProfile', userId ?? 'anonymous'],
    queryFn: async () => {
      if (!userId) return null;
      const sb = getSupabase();
      const { data, error } = await sb
        .from('nutrition_profiles')
        .select('height_cm, weight_kg, sex, age, goal, activity_level, targets_json')
        .eq('user_id', userId)
        .maybeSingle();
      if (error) throw error;
      return data ? fromRemoteRow(data as RemoteRow) : null;
    },
    enabled: Boolean(userId) && !hydratedFromRemote,
  });

  useEffect(() => {
    if (!userId || hydratedFromRemote || query.isLoading) return;
    if (query.data) {
      setProfile(query.data.profile, query.data.targets);
    }
    setHydratedFromRemote(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once per login when the remote fetch settles
  }, [userId, hydratedFromRemote, query.isLoading, query.data]);

  const saveMutation = useMutation({
    mutationFn: async (input: NutritionProfileInput) => {
      const computedTargets = calculateMacroTargets(input);
      setProfile(input, computedTargets);

      if (userId) {
        try {
          const sb = getSupabase();
          const row = {
            user_id: userId,
            height_cm: input.heightCm,
            weight_kg: input.weightKg,
            sex: input.sex,
            age: input.age,
            goal: input.goal,
            activity_level: input.activityLevel,
            targets_json: computedTargets,
            updated_at: new Date().toISOString(),
          };
          const { error } = await sb.from('nutrition_profiles').upsert(row, { onConflict: 'user_id' });
          if (error) throw error;
        } catch (error) {
          throw new Error(formatSupabaseNetworkError(error));
        }
      }
      return computedTargets;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['nutritionProfile', userId ?? 'anonymous'] }),
  });

  return {
    profile,
    targets,
    userId,
    isLoading: query.isLoading && !hydratedFromRemote,
    saveProfile: (input: NutritionProfileInput) => saveMutation.mutateAsync(input),
    isSaving: saveMutation.isPending,
    saveError: saveMutation.error,
    saveSuccess: saveMutation.isSuccess,
  };
}
