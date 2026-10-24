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

type ShoppingNameRow = {
  id: string;
  name: string;
  checked: boolean;
  sort_order: number;
  name_key?: string;
};

/**
 * name_key is lower(trim(name)). An unchecked row stays put, including its
 * sort_order. A checked row is reopened in place and counts as added.
 */
async function insertShoppingItems(
  userId: string | undefined,
  names: string[],
  existingCount: number,
): Promise<number> {
  if (!userId) throw new Error('Sign in required');
  const uniqueNew = uniqueItemNames(names);
  if (uniqueNew.length === 0) return 0;

  const sb = getSupabase();
  const keys = uniqueNew.map((name) => normalizeName(name));
  const { data: existingRows, error: readError } = await sb
    .from('shopping_items')
    .select('id, name, checked, sort_order, name_key')
    .eq('user_id', userId)
    .in('name_key', keys);
  if (readError) throw readError;

  const matches = (existingRows ?? []) as ShoppingNameRow[];
  const toUncheck: string[] = [];
  const toInsert: { user_id: string; name: string; checked: boolean; sort_order: number }[] = [];
  let sortOrder = existingCount + 1;

  for (const name of uniqueNew) {
    const key = normalizeName(name);
    const named = matches.filter((row) => (row.name_key ?? normalizeName(row.name)) === key);
    if (named.some((row) => !row.checked)) continue;

    const checked = named.find((row) => row.checked);
    if (checked) {
      toUncheck.push(checked.id);
      continue;
    }

    toInsert.push({
      user_id: userId,
      name,
      checked: false,
      sort_order: sortOrder,
    });
    sortOrder += 1;
  }

  if (toUncheck.length > 0) {
    const { error } = await sb
      .from('shopping_items')
      .update({ checked: false })
      .in('id', toUncheck)
      .eq('user_id', userId);
    if (error) throw error;
  }

  if (toInsert.length > 0) {
    const { error } = await sb.from('shopping_items').insert(toInsert);
    if (error) throw error;
  }

  return toInsert.length + toUncheck.length;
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
