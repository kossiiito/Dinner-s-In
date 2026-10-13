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

export function readMutationError(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim()) return error.message.trim();
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message: unknown }).message;
    if (typeof message === 'string' && message.trim()) return message.trim();
  }
  return fallback;
}

/**
 * name_key is generated as lower(trim(name)). PostgREST on_conflict cannot
 * target that expression, so the batch upsert conflicts on the stored column.
 */
const SHOPPING_NAME_CONFLICT = 'user_id,name_key';

async function insertShoppingItems(
  userId: string | undefined,
  names: string[],
  existingCount: number,
): Promise<number> {
  if (!userId) throw new Error('Sign in required');
  const uniqueNew = uniqueItemNames(names);
  if (uniqueNew.length === 0) return 0;

  const sb = getSupabase();
  let sortOrder = existingCount + 1;
  const rows = uniqueNew.map((name) => {
    const row = {
      user_id: userId,
      name,
      checked: false,
      sort_order: sortOrder,
    };
    sortOrder += 1;
    return row;
  });

  const { data, error } = await sb
    .from('shopping_items')
    .upsert(rows, {
      onConflict: SHOPPING_NAME_CONFLICT,
      ignoreDuplicates: true,
    })
    .select('id');
  if (error) throw error;
  return Array.isArray(data) ? data.length : 0;
}

function uniqueItemNames(names: string[]): string[] {
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const raw of names) {
    const name = raw.trim();
    if (!name) continue;
    const key = normalizeName(name);
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(name);
  }
  return unique;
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
      const inserted = await insertShoppingItems(userId, [name], query.data?.length ?? 0);
      return inserted > 0;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey }),
  });

  const addManyMutation = useMutation({
    mutationFn: async (names: string[]) => insertShoppingItems(userId, names, query.data?.length ?? 0),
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

  const clearCheckedMutation = useMutation({
    mutationFn: async () => {
      if (!userId) throw new Error('Sign in required');
      const sb = getSupabase();
      const { error } = await sb
        .from('shopping_items')
        .delete()
        .eq('user_id', userId)
        .eq('checked', true);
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
    clearChecked: () => clearCheckedMutation.mutateAsync(),
    isClearing: clearCheckedMutation.isPending,
    isAdding: addMutation.isPending,
  };
}
