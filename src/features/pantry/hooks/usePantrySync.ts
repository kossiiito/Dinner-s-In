import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useAuthSession } from '@/features/auth/hooks/useAuthSession';
import {
  cancelPantryReminder,
  schedulePantryReminders,
} from '@/features/receipt/utils/scheduleReminders';
import { track } from '@/shared/analytics/analytics';
import { formatSupabaseNetworkError, getSupabase } from '@/shared/api/supabase';
import { bg } from '@/shared/i18n/strings';

import {
  mergePantryQuantity,
  pantryNameKey,
  usePantryStore,
  type PantryItem,
  type PantryTombstone,
} from '../state/pantryStore';
import { runPantryRefresh } from '../utils/runPantryRefresh';

const SUPABASE_ID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const PANTRY_SYNC_NOT_READY = 'Pantry sync has not finished. This item is saved on this device.';

function isSupabaseId(id: string): boolean {
  return SUPABASE_ID_RE.test(id);
}

function isUniqueViolation(error: unknown): boolean {
  return Boolean(error && typeof error === 'object' && (error as { code?: unknown }).code === '23505');
}

/** ILIKE wildcards. A literal percent or underscore in a product name must not widen the match. */
function escapeIlikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (character) => `\\${character}`);
}

function collapsePantryByName(items: PantryItem[]): { items: PantryItem[]; mergedIds: Set<string> } {
  const next: PantryItem[] = [];
  const indexByKey = new Map<string, number>();
  const mergedIds = new Set<string>();

  for (const item of items) {
    const key = pantryNameKey(item.name);
    if (!key) {
      next.push(item);
      continue;
    }

    const index = indexByKey.get(key);
    if (index == null) {
      indexByKey.set(key, next.length);
      next.push(item);
      continue;
    }

    const existing = next[index];
    const keeper = isSupabaseId(item.id) && !isSupabaseId(existing.id) ? item : existing;
    const incoming = keeper === item ? existing : item;
    const quantity = mergePantryQuantity(keeper, incoming);
    next[index] = {
      ...keeper,
      quantity: quantity.quantity,
      unit: quantity.unit,
    };
    if (keeper !== existing) mergedIds.delete(existing.id);
    mergedIds.add(keeper.id);
  }

  return { items: next, mergedIds };
}

function collapsePantryIds(
  items: PantryItem[],
  replacements: Map<string, string>,
  mergedQuantities: Map<string, Pick<PantryItem, 'quantity' | 'unit'>>,
): PantryItem[] {
  const seen = new Map<string, number>();
  const next: PantryItem[] = [];
  for (const item of items) {
    const remoteId = replacements.get(item.id);
    const mergedQuantity = mergedQuantities.get(item.id);
    let updated = remoteId ? { ...item, id: remoteId } : item;
    if (mergedQuantity) {
      updated = { ...updated, quantity: mergedQuantity.quantity, unit: mergedQuantity.unit };
    }

    const index = seen.get(updated.id);
    if (index == null) {
      seen.set(updated.id, next.length);
      next.push(updated);
      continue;
    }

    const existing = next[index];
    if (mergedQuantity) {
      next[index] = {
        ...existing,
        quantity: mergedQuantity.quantity,
        unit: mergedQuantity.unit,
      };
      continue;
    }

    const quantity = mergePantryQuantity(existing, updated);
    next[index] = {
      ...existing,
      quantity: quantity.quantity,
      unit: quantity.unit,
    };
  }
  return next;
}

/** The reminder id is the name key, so a rename moves the reminder to the new name. */
function renameReminder(before: PantryItem, after: PantryItem): void {
  if (pantryNameKey(before.name) === pantryNameKey(after.name)) return;
  void cancelPantryReminder(before.name);
  // Scheduling asks for notification permission, so only items that had a reminder.
  if (after.reminderAt) void schedulePantryReminders([after]).catch(() => 0);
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

async function deletePantryItemById(userId: string, id: string): Promise<void> {
  if (!isSupabaseId(id)) return;
  const sb = getSupabase();
  const { error } = await sb.from('pantry_items').delete().eq('id', id).eq('user_id', userId);
  if (error) throw error;
  if (__DEV__) {
    console.debug('[pantry-sync] cloud delete success (by id)', { id });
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

/**
 * Remote rows stay, with their ids and dates. A local add that still has no
 * Supabase id and the same name is summed into that row. Other local rows
 * stay. Tombstoned ids stay out. A local row that already has a cloud id is
 * replaced by the remote copy of that id.
 * `quantityChangedIds` still hold the pre-add amount on the server.
 */
function mergePulledPantry(
  remote: PantryItem[],
  local: PantryItem[],
  tombstones: PantryTombstone[],
): { items: PantryItem[]; quantityChangedIds: string[] } {
  const blocked = new Set(tombstones.map((entry) => entry.id));
  const remoteKept = remote.filter((item) => !blocked.has(item.id));
  const pending = local.filter((item) => !isSupabaseId(item.id) && !blocked.has(item.id));
  const collapsed = collapsePantryByName([...remoteKept, ...pending]);
  const quantityChangedIds = [...collapsed.mergedIds].filter((id) => isSupabaseId(id));
  return { items: collapsed.items, quantityChangedIds };
}

type PantryUpsertResult = {
  id: string;
  /** Cloud total after a 23505 conflict. Absent when the local row was written as-is. */
  mergedQuantity?: Pick<PantryItem, 'quantity' | 'unit'>;
};

function remoteQuantity(row: { quantity?: unknown; unit?: unknown }): Pick<PantryItem, 'quantity' | 'unit'> {
  return {
    quantity: row.quantity == null ? undefined : Number(row.quantity),
    unit: typeof row.unit === 'string' ? row.unit : undefined,
  };
}

async function readPantryByName(userId: string, name: string) {
  const sb = getSupabase();
  const { data, error } = await sb
    .from('pantry_items')
    .select('id, quantity, unit')
    .eq('user_id', userId)
    .ilike('name', escapeIlikePattern(pantryNameKey(name)))
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function upsertPantryItem(userId: string, item: PantryItem): Promise<PantryUpsertResult> {
  const sb = getSupabase();
  const fields = pantryCloudFields(item);

  if (isSupabaseId(item.id)) {
    const { error } = await sb
      .from('pantry_items')
      .update({ name: item.name, ...fields })
      .eq('id', item.id)
      .eq('user_id', userId);
    if (error) throw error;
    return { id: item.id };
  }

  const existing = await readPantryByName(userId, item.name);
  if (existing?.id) {
    const { error } = await sb
      .from('pantry_items')
      .update(fields)
      .eq('id', existing.id)
      .eq('user_id', userId);
    if (error) throw error;
    return { id: String(existing.id) };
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

  if (error && isUniqueViolation(error)) {
    const conflict = await readPantryByName(userId, item.name);
    if (!conflict?.id) throw error;
    const merged = mergePantryQuantity(remoteQuantity(conflict), item);
    const { error: updateError } = await sb
      .from('pantry_items')
      .update({
        quantity: merged.quantity ?? null,
        unit: merged.unit ?? null,
      })
      .eq('id', conflict.id)
      .eq('user_id', userId);
    if (updateError) throw updateError;
    return { id: String(conflict.id), mergedQuantity: merged };
  }

  if (error) throw error;
  return { id: data.id };
}

type PullStatus = 'pending' | 'success' | 'error' | 'dropped';

type PullSession = {
  userId: string;
  generation: number;
  status: PullStatus;
  error: unknown;
  promise: Promise<void>;
};

let pullSerial = 0;
let pullSession: PullSession | null = null;
/** Cloud rows that absorbed a local add during pull and still need that total saved. */
const foldedCloudIds = new Set<string>();

export function resetPantrySyncSessionForTests(): void {
  pullSerial += 1;
  pullSession = null;
  foldedCloudIds.clear();
}

function pullIsStale(serial: number, generation: number): boolean {
  return serial !== pullSerial || usePantryStore.getState().syncGeneration !== generation;
}

async function pullPantryForUser(userId: string, generation: number): Promise<boolean> {
  const serial = ++pullSerial;
  const sb = getSupabase();
  try {
    const { data, error } = await sb.from('pantry_items').select('*').eq('user_id', userId).order('name');
    if (pullIsStale(serial, generation)) return false;
    if (error) throw error;
    const mapped = (data ?? []).map((row) => mapRemoteRow(row as Record<string, unknown>));
    usePantryStore.setState((state) => {
      if (state.syncGeneration !== generation) return {};
      const merged = mergePulledPantry(mapped, state.items, state.tombstones ?? []);
      for (const id of merged.quantityChangedIds) foldedCloudIds.add(id);
      return {
        items: merged.items,
        pullReadyUserId: userId,
      };
    });
    return (
      usePantryStore.getState().pullReadyUserId === userId &&
      usePantryStore.getState().syncGeneration === generation
    );
  } catch (error) {
    if (pullIsStale(serial, generation)) return false;
    throw error;
  }
}

function startPull(userId: string): Promise<void> {
  const generation = usePantryStore.getState().syncGeneration;
  if (
    pullSession?.userId === userId &&
    pullSession.generation === generation &&
    pullSession.status === 'pending'
  ) {
    return pullSession.promise;
  }
  if (
    pullSession?.userId === userId &&
    pullSession.generation === generation &&
    pullSession.status === 'error'
  ) {
    return Promise.reject(pullSession.error ?? new Error(PANTRY_SYNC_NOT_READY));
  }
  if (usePantryStore.getState().pullReadyUserId === userId) return Promise.resolve();

  const session: PullSession = {
    userId,
    generation,
    status: 'pending',
    error: null,
    promise: Promise.resolve(),
  };
  pullSession = session;
  session.promise = pullPantryForUser(userId, generation).then(
    (applied) => {
      session.status = applied ? 'success' : 'dropped';
    },
    (error: unknown) => {
      session.status = 'error';
      session.error = error;
      throw error;
    },
  );
  return session.promise;
}

async function awaitReadyPull(userId: string): Promise<boolean> {
  const generation = usePantryStore.getState().syncGeneration;
  await startPull(userId);
  if (usePantryStore.getState().pullReadyUserId === userId) return true;
  if (usePantryStore.getState().syncGeneration !== generation) {
    await startPull(userId);
  }
  return usePantryStore.getState().pullReadyUserId === userId;
}

/** Deletes only ids the user already asked to remove. Missing local rows are not a delete signal. */
async function syncRemoteDeletions(userId: string): Promise<void> {
  const pending = [...(usePantryStore.getState().tombstones ?? [])];
  for (const tombstone of pending) {
    await deletePantryItemById(userId, tombstone.id);
    usePantryStore.setState((state) => ({
      tombstones: (state.tombstones ?? []).filter((entry) => entry.id !== tombstone.id),
    }));
  }
}

async function upsertUnsyncedItems(userId: string): Promise<void> {
  const collapsed = collapsePantryByName(usePantryStore.getState().items);
  const replacements = new Map<string, string>();
  const mergedQuantities = new Map<string, Pick<PantryItem, 'quantity' | 'unit'>>();
  for (const item of collapsed.items) {
    const folded = foldedCloudIds.has(item.id);
    if (isSupabaseId(item.id) && !collapsed.mergedIds.has(item.id) && !folded) continue;
    const result = await upsertPantryItem(userId, item);
    foldedCloudIds.delete(item.id);
    if (result.id !== item.id) replacements.set(item.id, result.id);
    if (result.mergedQuantity) mergedQuantities.set(item.id, result.mergedQuantity);
  }
  usePantryStore.setState((state) => {
    const named = collapsePantryByName(state.items).items;
    const items = collapsePantryIds(named, replacements, mergedQuantities);
    const changed =
      items.length !== state.items.length ||
      items.some((item, index) => item !== state.items[index]);
    return changed ? { items } : {};
  });
}

export function usePantrySyncController() {
  const { userId } = useAuthSession();
  const items = usePantryStore((s) => s.items);
  const syncGeneration = usePantryStore((s) => s.syncGeneration);
  const addItem = usePantryStore((s) => s.addItem);
  const updateItem = usePantryStore((s) => s.updateItem);
  const removeItem = usePantryStore((s) => s.removeItem);
  const restoreItem = usePantryStore((s) => s.restoreItem);
  const qc = useQueryClient();
  const remote = usePantryRemoteList(userId);
  const [lastError, setLastError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);

  const pullMutation = useMutation({
    mutationFn: async (nextUserId: string) => {
      await startPull(nextUserId);
      return usePantryStore.getState().pullReadyUserId === nextUserId;
    },
    onSuccess: (applied) => {
      if (!applied || !userId) return;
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
      const ready = await awaitReadyPull(userId);
      if (!ready) throw new Error(PANTRY_SYNC_NOT_READY);
      await syncRemoteDeletions(userId);
      await upsertUnsyncedItems(userId);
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
    if (!userId) throw new Error('Sign in to sync your pantry');
    const generation = usePantryStore.getState().syncGeneration;
    if (
      pullSession?.userId === userId &&
      pullSession.generation === generation &&
      pullSession.status === 'error'
    ) {
      pullSession = null;
    }
    usePantryStore.setState({ pullReadyUserId: null });
    await startPull(userId);
  }, [userId]);

  /** User-driven pull-to-refresh and retry. Reports through `lastError` instead of throwing. */
  const refresh = useCallback(async () => {
    if (!userId || syncMutation.isPending) return;
    const { pullReadyUserId, syncGeneration: generation } = usePantryStore.getState();
    const hasPulled = pullReadyUserId === userId;
    try {
      await runPantryRefresh({ hasPulled, pull: pullRemote, sync: syncNow });
    } catch (error: unknown) {
      // A failed re-pull must not block the syncs that worked before it.
      if (hasPulled && usePantryStore.getState().syncGeneration === generation) {
        usePantryStore.setState({ pullReadyUserId: userId });
        if (pullSession?.status === 'error') pullSession = null;
      }
      setLastError(formatSupabaseNetworkError(error));
    }
  }, [userId, syncMutation.isPending, pullRemote, syncNow]);

  const addItemAndSync = useCallback(
    async (item: Omit<PantryItem, 'id'>) => {
      addItem(item);
      track({ name: 'pantry_item_added', props: { count: 1, via: 'manual' } });
      if (!userId) return;
      if (usePantryStore.getState().pullReadyUserId === userId) {
        await syncMutation.mutateAsync();
        return;
      }
      setLastError(PANTRY_SYNC_NOT_READY);
      try {
        const ready = await awaitReadyPull(userId);
        if (!ready) return;
      } catch (error: unknown) {
        setLastError(formatSupabaseNetworkError(error));
        return;
      }
      await syncMutation.mutateAsync();
    },
    [addItem, userId, syncMutation],
  );

  const updateItemAndSync = useCallback(
    async (id: string, patch: Partial<Omit<PantryItem, 'id'>>) => {
      const previous = usePantryStore.getState().items.find((entry) => entry.id === id);
      if (!previous) return;

      updateItem(id, patch);

      if (!userId) {
        renameReminder(previous, { ...previous, ...patch });
        return;
      }

      try {
        if (isSupabaseId(id)) {
          // Update this remote row by id. Looking the new name up would match the
          // other product and overwrite it.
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
        renameReminder(previous, { ...previous, ...patch });
      } catch (err) {
        const { id: _discard, ...previousPatch } = previous;
        updateItem(id, previousPatch);
        const message = isUniqueViolation(err)
          ? bg.pantry.renameConflict
          : formatSupabaseNetworkError(err);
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

      const syncRemote = Boolean(userId) && isSupabaseId(item.id);
      if (syncRemote) {
        usePantryStore.getState().addTombstone({ id: item.id, name: item.name });
      }
      removeItem(id);

      if (!syncRemote || !userId) {
        void cancelPantryReminder(item.name);
        return;
      }

      try {
        await deletePantryItemById(userId, item.id);
        usePantryStore.getState().removeTombstone(item.id);
        void cancelPantryReminder(item.name);
        setLastError(null);
        setLastSyncedAt(new Date());
        void qc.invalidateQueries({ queryKey: ['pantry', userId] });
      } catch (err) {
        restoreItem(item);
        // The delete did not succeed and the item is back, so do not retry it.
        // A crash after the tombstone write still retries on the next sync.
        usePantryStore.getState().removeTombstone(item.id);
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

  const pullAsyncRef = useRef(pullMutation.mutateAsync);
  pullAsyncRef.current = pullMutation.mutateAsync;

  useEffect(() => {
    if (!userId) return;
    void pullAsyncRef.current(userId).catch(() => undefined);
  }, [userId, syncGeneration]);

  return {
    items,
    userId,
    remote,
    syncNow,
    pullRemote,
    refresh,
    addItemAndSync,
    updateItemAndSync,
    removeItemAndSync,
    syncState: syncMutation.status,
    lastError,
    lastSyncedAt,
    isSyncing: syncMutation.isPending || pullMutation.isPending,
  };
}
