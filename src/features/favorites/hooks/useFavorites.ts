import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useAuthSession } from '@/features/auth/hooks/useAuthSession';
import type { MealRecipe } from '@/features/suggestions/hooks/useSuggestionsQuery';
import { getSupabase } from '@/shared/api/supabase';

export type FavoriteRecipe = MealRecipe & {
  favoriteId: string;
  recipeId: string;
};

export function useFavorites() {
  const { userId } = useAuthSession();
  const qc = useQueryClient();
  const queryKey = ['favorites', userId ?? 'anonymous'];

  const query = useQuery({
    queryKey,
    queryFn: async (): Promise<FavoriteRecipe[]> => {
      if (!userId) return [];
      const sb = getSupabase();
      const { data, error } = await sb
        .from('favorites')
        .select('id, recipe_id, recipes(id, title, body_json)')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });
      if (error) throw error;

      return (data ?? []).map((row) => {
        const raw = row.recipes as unknown;
        const recipe = (Array.isArray(raw) ? raw[0] : raw) as
          | { id: string; title: string; body_json: MealRecipe }
          | null
          | undefined;
        const body = recipe?.body_json ?? { title: 'Recipe', ingredients: [], steps: [], nutrition_disclaimer: '' };
        return {
          ...body,
          title: recipe?.title ?? body.title,
          id: recipe?.id,
          recipeId: row.recipe_id,
          favoriteId: row.id,
        };
      });
    },
    enabled: Boolean(userId),
  });

  const addMutation = useMutation({
    mutationFn: async (recipeId: string) => {
      if (!userId) throw new Error('Sign in required');
      const sb = getSupabase();
      const { error } = await sb.from('favorites').insert({ user_id: userId, recipe_id: recipeId });
      if (error && !error.message.includes('duplicate')) throw error;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey }),
  });

  const removeMutation = useMutation({
    mutationFn: async (recipeId: string) => {
      if (!userId) throw new Error('Sign in required');
      const sb = getSupabase();
      const { error } = await sb.from('favorites').delete().eq('user_id', userId).eq('recipe_id', recipeId);
      if (error) throw error;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey }),
  });

  const isFavorite = (recipeId?: string) =>
    Boolean(recipeId && query.data?.some((f) => f.recipeId === recipeId));

  return {
    favorites: query.data ?? [],
    isLoading: query.isLoading,
    userId,
    addFavorite: (recipeId: string) => addMutation.mutateAsync(recipeId),
    removeFavorite: (recipeId: string) => removeMutation.mutateAsync(recipeId),
    isFavorite,
    isToggling: addMutation.isPending || removeMutation.isPending,
  };
}
