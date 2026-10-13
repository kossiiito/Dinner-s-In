import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';

import { useAuthSession } from '@/features/auth/hooks/useAuthSession';
import { formatSupabaseNetworkError, getSupabase } from '@/shared/api/supabase';

import { usePantryStore, type PantryItem } from '../state/pantryStore';

const SUPABASE_ID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isSupabaseId(id: string): boolean {
  return SUPABASE_ID_RE.test(id);
}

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

async function deletePantryItemFromCloud(userId: string, item: PantryItem): Promise<void> {
  const sb = getSupabase();

  if (isSupabaseId(item.id)) {
    const { error } = await sb.from('pantry_items').delete().eq('id', item.id).eq('user_id', userId);
    if (error) throw error;
    if (__DEV__) {
      console.debug('[pantry-sync] cloud delete success (by id)', { id: item.id, name: item.name });
    }
    return;
  }

  const { error } = await sb.from('pantry_items').delete().eq('user_id', userId).eq('name', item.name);
  if (error) throw error;
  if (__DEV__) {
    console.debug('[pantry-sync] cloud delete success (by name)', { name: item.name });
  }
}

function pantryCloudFields(item: PantryItem) {
  return {
    quantity: item.quantity ?? null,
    unit: item.unit ?? null,
    purchased_at: item.purchasedAt ?? null,
    estimated_expires_at: item.estimatedExpiresAt ?? null,
    reminder_at: item.reminderAt ?? null,
    reminder_type: item.reminderType ?? null,
    category: item.category ?? null,
    source: item.source ?? 'app',
  };
}

function mapRemoteRow(row: Record<string, unknown>): PantryItem {
  return {
    id: String(row.id),
    name: String(row.name),
    quantity: row.quantity != null ? Number(row.quantity) : undefined,
    unit: typeof row.unit === 'string' ? row.unit : undefined,
    purchasedAt: typeof row.purchased_at === 'string' ? row.purchased_at : undefined,
    estimatedExpiresAt:
      typeof row.estimated_expires_at === 'string' ? row.estimated_expires_at : undefined,
    reminderAt: typeof row.reminder_at === 'string' ? row.reminder_at : undefined,
    reminderType:
      row.reminder_type === 'use_soon' ||
      row.reminder_type === 'forgotten_check' ||
      row.reminder_type === 'none'
        ? row.reminder_type
        : undefined,
    category: typeof row.category === 'string' ? row.category : undefined,
    source:
      row.source === 'receipt' || row.source === 'manual' || row.source === 'app'
        ? row.source
        : undefined,
  };
}

async function upsertPantryItem(userId: string, item: PantryItem): Promise<string> {
  const sb = getSupabase();
  const { data: existing } = await sb
    .from('pantry_items')
    .select('id')
    .eq('user_id', userId)
    .eq('name', item.name)
    .maybeSingle();

  const fields = pantryCloudFields(item);

  if (existing?.id) {
    const { error } = await sb
      .from('pantry_items')
      .update(fields)
      .eq('id', existing.id)
      .eq('user_id', userId);
    if (error) throw error;
    return existing.id;
  }

  const { data, error } = await sb
    .from('pantry_items')
    .insert({
      user_id: userId,
      name: item.name,
      ...fields,
    })
    .select('id')
    .single();
  if (error) throw error;
  return data.id;
}

async function syncRemoteDeletions(userId: string, localItems: PantryItem[]): Promise<void> {
  const sb = getSupabase();
  const { data: remoteRows, error } = await sb
    .from('pantry_items')
    .select('id, name')
    .eq('user_id', userId);
  if (error) throw error;

  const localIds = new Set(localItems.filter((item) => isSupabaseId(item.id)).map((item) => item.id));
  const localNames = new Set(localItems.map((item) => item.name.toLowerCase()));

  for (const row of remoteRows ?? []) {
    const stillLocal =
      localIds.has(row.id) || localNames.has(String(row.name).toLowerCase());
    if (!stillLocal) {
      await deletePantryItemFromCloud(userId, { id: row.id, name: row.name });
    }
  }
}

export function usePantrySyncController() {
  const { userId } = useAuthSession();
  const items = usePantryStore((s) => s.items);
  const addItem = usePantryStore((s) => s.addItem);
  const updateItem = usePantryStore((s) => s.updateItem);
  const removeItem = usePantryStore((s) => s.removeItem);
  const restoreItem = usePantryStore((s) => s.restoreItem);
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
      const mapped: PantryItem[] = (data ?? []).map((row) =>
        mapRemoteRow(row as Record<string, unknown>),
      );
      setItems(mapped);
      return mapped;
    },
    onSuccess: () => {
      setLastError(null);
      setLastSyncedAt(new Date());
      void qc.invalidateQueries({ queryKey: ['pantry', userId] });
    },
    onError: (err) => {
      setLastError(formatSupabaseNetworkError(err));
    },
  });

  const syncMutation = useMutation({
    mutationFn: async () => {
      if (!userId) throw new Error('Sign in to sync your pantry');
      // Read the freshest items directly from the store rather than the
      // render-scoped `items` closure: this mutation can be triggered
      // synchronously right after a local add/remove, before React has
      // re-rendered with the updated list.
      const currentItems = usePantryStore.getState().items;
      await syncRemoteDeletions(userId, currentItems);

      const updatedItems: PantryItem[] = [];
      for (const item of currentItems) {
        const remoteId = await upsertPantryItem(userId, item);
        updatedItems.push(remoteId === item.id ? item : { ...item, id: remoteId });
      }

      if (updatedItems.some((item, index) => item.id !== currentItems[index]?.id)) {
        setItems(updatedItems);
      }
    },
    onSuccess: () => {
      setLastError(null);
      setLastSyncedAt(new Date());
      void qc.invalidateQueries({ queryKey: ['pantry', userId] });
    },
    onError: (err) => {
      setLastError(formatSupabaseNetworkError(err));
    },
  });

  const syncNow = useCallback(async () => {
    await syncMutation.mutateAsync();
  }, [syncMutation]);

  const pullRemote = useCallback(async () => {
    await pullMutation.mutateAsync();
  }, [pullMutation]);

  const addItemAndSync = useCallback(
    async (item: Omit<PantryItem, 'id'>) => {
      addItem(item);
      if (!userId) return;
      await syncMutation.mutateAsync();
    },
    [addItem, userId, syncMutation],
  );

  const updateItemAndSync = useCallback(
    async (id: string, patch: Partial<Omit<PantryItem, 'id'>>) => {
      const previous = usePantryStore.getState().items.find((entry) => entry.id === id);
      if (!previous) return;

      updateItem(id, patch);

      if (!userId) return;

      try {
        if (isSupabaseId(id)) {
          // Update the existing remote row directly by id — the shared
          // upsertPantryItem() below looks rows up *by name*, which would
          // create a duplicate row instead of renaming this one.
          const updated: PantryItem = { ...previous, ...patch };
          const sb = getSupabase();
          const { error } = await sb
            .from('pantry_items')
            .update({ name: updated.name, ...pantryCloudFields(updated) })
            .eq('id', id)
            .eq('user_id', userId);
          if (error) throw error;
        } else {
          // Not yet synced remotely (still a local-only id) — a full sync
          // will insert it with the freshly-edited values.
          await syncMutation.mutateAsync();
        }
        setLastError(null);
        setLastSyncedAt(new Date());
        void qc.invalidateQueries({ queryKey: ['pantry', userId] });
      } catch (err) {
        const { id: _discard, ...previousPatch } = previous;
        updateItem(id, previousPatch);
        const message = formatSupabaseNetworkError(err);
        setLastError(message);
        throw err;
      }
    },
    [userId, qc, updateItem, syncMutation],
  );

  const removeItemAndSync = useCallback(
    async (id: string) => {
      const item = usePantryStore.getState().items.find((entry) => entry.id === id);
      if (!item) return;

      removeItem(id);

      if (!userId) return;

      try {
        await deletePantryItemFromCloud(userId, item);
        setLastError(null);
        setLastSyncedAt(new Date());
        void qc.invalidateQueries({ queryKey: ['pantry', userId] });
      } catch (err) {
        restoreItem(item);
        const message = formatSupabaseNetworkError(err);
        if (__DEV__) {
          console.debug('[pantry-sync] cloud delete failed', {
            id: item.id,
            name: item.name,
            error: message,
          });
        }
        setLastError(message);
        throw err;
      }
    },
    [userId, qc, removeItem, restoreItem],
  );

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
    addItemAndSync,
    updateItemAndSync,
    removeItemAndSync,
    syncState: syncMutation.status,
    lastError,
    lastSyncedAt,
    isSyncing: syncMutation.isPending || pullMutation.isPending,
  };
}
