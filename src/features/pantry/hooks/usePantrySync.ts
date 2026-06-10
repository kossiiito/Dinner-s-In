import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';

import { useAuthSession } from '@/features/auth/hooks/useAuthSession';
import { getSupabase } from '@/shared/api/supabase';

import { usePantryStore, type PantryItem } from '../state/pantryStore';

export function usePantryRemoteList(userId?: string) {
  return useQuery({
    queryKey: ['pantry', userId ?? 'anonymous'],
    queryFn: async () => {
      if (!userId) return [];
      const sb = getSupabase();
      const { data, error } = await sb.from('pantry_items').select('*').eq('user_id', userId).order('name');
      if (error) throw error;
      return data ?? [];
    },
    enabled: Boolean(userId),
  });
}

async function upsertPantryItem(userId: string, item: PantryItem): Promise<void> {
  const sb = getSupabase();
  const { data: existing } = await sb
    .from('pantry_items')
    .select('id')
    .eq('user_id', userId)
    .eq('name', item.name)
    .maybeSingle();

  if (existing?.id) {
    const { error } = await sb
      .from('pantry_items')
      .update({ quantity: item.quantity ?? null, unit: item.unit ?? null })
      .eq('id', existing.id);
    if (error) throw error;
    return;
  }

  const { error } = await sb.from('pantry_items').insert({
    user_id: userId,
    name: item.name,
    quantity: item.quantity ?? null,
    unit: item.unit ?? null,
    source: 'app',
  });
  if (error) throw error;
}

export function usePantrySyncController() {
  const { userId } = useAuthSession();
  const items = usePantryStore((s) => s.items);
  const setItems = useCallback((remoteItems: PantryItem[]) => {
    usePantryStore.setState({ items: remoteItems });
  }, []);
  const qc = useQueryClient();
  const remote = usePantryRemoteList(userId);
  const [lastError, setLastError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);

  const pullMutation = useMutation({
    mutationFn: async () => {
      if (!userId) throw new Error('Sign in to sync your pantry');
      const sb = getSupabase();
      const { data, error } = await sb.from('pantry_items').select('*').eq('user_id', userId).order('name');
      if (error) throw error;
      const mapped: PantryItem[] = (data ?? []).map((row) => ({
        id: row.id,
        name: row.name,
        quantity: row.quantity ?? undefined,
        unit: row.unit ?? undefined,
      }));
      setItems(mapped);
      return mapped;
    },
    onSuccess: () => {
      setLastError(null);
      setLastSyncedAt(new Date());
      void qc.invalidateQueries({ queryKey: ['pantry', userId] });
    },
    onError: (err) => {
      setLastError(err instanceof Error ? err.message : 'Sync failed');
    },
  });

  const syncMutation = useMutation({
    mutationFn: async () => {
      if (!userId) throw new Error('Sign in to sync your pantry');
      for (const item of items) {
        await upsertPantryItem(userId, item);
      }
    },
    onSuccess: () => {
      setLastError(null);
      setLastSyncedAt(new Date());
      void qc.invalidateQueries({ queryKey: ['pantry', userId] });
    },
    onError: (err) => {
      setLastError(err instanceof Error ? err.message : 'Sync failed');
    },
  });

  const syncNow = useCallback(async () => {
    await syncMutation.mutateAsync();
  }, [syncMutation]);

  const pullRemote = useCallback(async () => {
    await pullMutation.mutateAsync();
  }, [pullMutation]);

  useEffect(() => {
    if (userId && remote.data && remote.data.length > 0 && items.every((i) => i.id.length < 12)) {
      void pullRemote().catch(() => undefined);
    }
  }, [userId, remote.data?.length]);

  return {
    items,
    userId,
    remote,
    syncNow,
    pullRemote,
    syncState: syncMutation.status,
    lastError,
    lastSyncedAt,
    isSyncing: syncMutation.isPending || pullMutation.isPending,
  };
}
