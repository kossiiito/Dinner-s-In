import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useAuthSession } from '@/features/auth/hooks/useAuthSession';
import type { MealRecipe } from '@/features/suggestions/hooks/useSuggestionsQuery';
import { getSupabase } from '@/shared/api/supabase';

export type FavoriteRecipe = MealRecipe & {
  favoriteId: string;
  recipeId: string;
};

type FavoriteRecipeRow = {
  id: string;
  recipe_id: string;
  recipe_snapshot?: unknown;
  recipes?: unknown;
};

function isRecipeSnapshot(value: unknown): value is MealRecipe {
  if (!value || typeof value !== 'object') return false;
  const recipe = value as Partial<MealRecipe>;
  return (
    typeof recipe.title === 'string' &&
    Array.isArray(recipe.ingredients) &&
    Array.isArray(recipe.steps)
  );
}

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
        .select('id, recipe_id, recipe_snapshot, recipes(id, title, body_json)')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });
      if (error) throw error;

      return ((data ?? []) as unknown as FavoriteRecipeRow[]).map((row) => {
        const raw = row.recipes;
        const recipe = (Array.isArray(raw) ? raw[0] : raw) as
          | { id: string; title: string; body_json: MealRecipe }
          | null
          | undefined;
        // New rows use an immutable snapshot. The joined cached recipe remains
        // a fallback for favorites created before recipe_snapshot existed.
        const body = isRecipeSnapshot(row.recipe_snapshot)
          ? row.recipe_snapshot
          : recipe?.body_json ?? {
              title: 'Recipe',
              ingredients: [],
              steps: [],
              nutrition_disclaimer: '',
            };
        return {
          ...body,
          title: isRecipeSnapshot(row.recipe_snapshot) ? body.title : recipe?.title ?? body.title,
          id: recipe?.id ?? row.recipe_id,
          recipeId: row.recipe_id,
          favoriteId: row.id,
        };
      });
    },
    enabled: Boolean(userId),
  });

  const addMutation = useMutation({
    mutationFn: async ({ recipeId, recipe }: { recipeId: string; recipe?: MealRecipe }) => {
      if (!userId) throw new Error('Sign in required');
      const sb = getSupabase();
      const { error } = await sb.from('favorites').insert({
        user_id: userId,
        recipe_id: recipeId,
        ...(recipe ? { recipe_snapshot: recipe } : {}),
      });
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
    addFavorite: (recipeId: string, recipe?: MealRecipe) =>
      addMutation.mutateAsync({ recipeId, recipe }),
    removeFavorite: (recipeId: string) => removeMutation.mutateAsync(recipeId),
    isFavorite,
    isToggling: addMutation.isPending || removeMutation.isPending,
  };
}
