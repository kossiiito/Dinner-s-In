import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useAuthSession } from '@/features/auth/hooks/useAuthSession';
import { getSupabase } from '@/shared/api/supabase';

export type ShoppingItem = {
  id: string;
  name: string;
  checked: boolean;
  sort_order: number;
};

function normalizeName(name: string): string {
  return name.trim().toLowerCase();
}

export function useShoppingList() {
  const { userId } = useAuthSession();
  const qc = useQueryClient();
  const queryKey = ['shopping', userId ?? 'anonymous'];

  const query = useQuery({
    queryKey,
    queryFn: async (): Promise<ShoppingItem[]> => {
      if (!userId) return [];
      const sb = getSupabase();
      const { data, error } = await sb
        .from('shopping_items')
        .select('id, name, checked, sort_order')
        .eq('user_id', userId)
        .order('sort_order');
      if (error) throw error;
      return (data ?? []) as ShoppingItem[];
    },
    enabled: Boolean(userId),
  });

  const addMutation = useMutation({
    mutationFn: async (name: string) => {
      if (!userId) throw new Error('Sign in required');
      const sb = getSupabase();
      const sortOrder = (query.data?.length ?? 0) + 1;
      const { error } = await sb.from('shopping_items').insert({
        user_id: userId,
        name: name.trim(),
        checked: false,
        sort_order: sortOrder,
      });
      if (error) throw error;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey }),
  });

  const addManyMutation = useMutation({
    mutationFn: async (names: string[]) => {
      if (!userId) throw new Error('Sign in required');
      const existing = new Set((query.data ?? []).map((i) => normalizeName(i.name)));
      const uniqueNew = Array.from(
        new Set(names.map((n) => n.trim()).filter(Boolean)),
      ).filter((name) => !existing.has(normalizeName(name)));

      if (uniqueNew.length === 0) return 0;

      const sb = getSupabase();
      let sortOrder = (query.data?.length ?? 0) + 1;
      for (const name of uniqueNew) {
        const { error } = await sb.from('shopping_items').insert({
          user_id: userId,
          name,
          checked: false,
          sort_order: sortOrder,
        });
        if (error) throw error;
        sortOrder += 1;
      }
      return uniqueNew.length;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey }),
  });

  const toggleMutation = useMutation({
    mutationFn: async ({ id, checked }: { id: string; checked: boolean }) => {
      if (!userId) throw new Error('Sign in required');
      const sb = getSupabase();
      const { error } = await sb
        .from('shopping_items')
        .update({ checked })
        .eq('id', id)
        .eq('user_id', userId);
      if (error) throw error;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey }),
  });

  const removeMutation = useMutation({
    mutationFn: async (id: string) => {
      if (!userId) throw new Error('Sign in required');
      const sb = getSupabase();
      const { error } = await sb.from('shopping_items').delete().eq('id', id).eq('user_id', userId);
      if (error) throw error;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey }),
  });

  return {
    items: query.data ?? [],
    isLoading: query.isLoading,
    userId,
    addItem: (name: string) => addMutation.mutateAsync(name),
    addManyItems: (names: string[]) => addManyMutation.mutateAsync(names),
    isAddingMany: addManyMutation.isPending,
    toggleItem: (id: string, checked: boolean) => toggleMutation.mutateAsync({ id, checked }),
    removeItem: (id: string) => removeMutation.mutateAsync(id),
    isAdding: addMutation.isPending,
  };
}
