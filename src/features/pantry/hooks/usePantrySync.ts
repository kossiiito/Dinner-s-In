import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { getSupabase } from '@/shared/api/supabase';

import { usePantryStore } from '../state/pantryStore';

/**
 * Server-state hooks pattern: optimistic local Zustand + React Query mutations to Supabase.
 * Replace `enabled: false` with session check when auth ships.
 */
export function usePantryRemoteList(userId?: string) {
  return useQuery({
    queryKey: ['pantry', userId ?? 'anonymous'],
    queryFn: async () => {
      if (!userId) return [];
      const sb = getSupabase();
      const { data, error } = await sb.from('pantry_items').select('*').eq('user_id', userId);
      if (error) throw error;
      return data ?? [];
    },
    enabled: Boolean(userId),
  });
}

export function usePantryPushMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: { userId: string; name: string }) => {
      const sb = getSupabase();
      const { data, error } = await sb.from('pantry_items').insert({ user_id: payload.userId, name: payload.name }).select();
      if (error) throw error;
      return data;
    },
    onSuccess: (_data, vars) => {
      void qc.invalidateQueries({ queryKey: ['pantry', vars.userId] });
    },
  });
}

/** Bridge hook: local CRUD is source of truth for MVP; call push when online auth exists. */
export function usePantrySyncController(userId?: string) {
  const items = usePantryStore((s) => s.items);
  const push = usePantryPushMutation();

  const syncNow = useCallback(async () => {
    if (!userId) return;
    // Stub batch sync — implement diffing + conflict resolution before production.
    await Promise.all(items.map((i) => push.mutateAsync({ userId, name: i.name }).catch(() => undefined)));
  }, [items, push, userId]);

  return { items, remote: usePantryRemoteList(userId), syncNow, pushState: push.status };
}
