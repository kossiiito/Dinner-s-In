import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useAuthSession } from '@/features/auth/hooks/useAuthSession';
import { formatSupabaseNetworkError, getSupabase } from '@/shared/api/supabase';

import type { MemberProfile, MemberProfileInput } from '../types';

type MemberProfileRow = {
  id: string;
  owner_user_id: string;
  display_name: string;
  kind: MemberProfile['kind'];
  allergies: string[] | null;
  dislikes: string[] | null;
  likes: string[] | null;
  notes: string | null;
  age_years: number | null;
  created_at: string;
  updated_at: string;
};

function fromRow(row: MemberProfileRow): MemberProfile {
  return {
    id: row.id,
    ownerUserId: row.owner_user_id,
    displayName: row.display_name,
    kind: row.kind,
    allergies: row.allergies ?? [],
    dislikes: row.dislikes ?? [],
    likes: row.likes ?? [],
    notes: row.notes,
    ageYears: row.age_years,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function useHouseholdProfiles() {
  const { userId } = useAuthSession();
  const qc = useQueryClient();
  const queryKey = ['memberProfiles', userId ?? 'anonymous'];

  const query = useQuery({
    queryKey,
    queryFn: async (): Promise<MemberProfile[]> => {
      if (!userId) return [];
      const sb = getSupabase();
      const { data, error } = await sb
        .from('member_profiles')
        .select('*')
        .eq('owner_user_id', userId)
        .order('created_at', { ascending: true });
      if (error) throw error;
      return ((data ?? []) as MemberProfileRow[]).map(fromRow);
    },
    enabled: Boolean(userId),
  });

  const createMutation = useMutation({
    mutationFn: async (input: MemberProfileInput) => {
      if (!userId) throw new Error('Sign in required');
      const sb = getSupabase();
      const { data, error } = await sb
        .from('member_profiles')
        .insert({
          owner_user_id: userId,
          display_name: input.displayName,
          kind: input.kind,
          allergies: input.allergies,
          dislikes: input.dislikes,
          likes: input.likes,
          notes: input.notes ?? null,
          age_years: input.ageYears ?? null,
        })
        .select('id')
        .single();
      if (error) throw new Error(formatSupabaseNetworkError(error));
      return (data as { id: string } | null)?.id;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey }),
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, input }: { id: string; input: MemberProfileInput }) => {
      if (!userId) throw new Error('Sign in required');
      const sb = getSupabase();
      const { error } = await sb
        .from('member_profiles')
        .update({
          display_name: input.displayName,
          kind: input.kind,
          allergies: input.allergies,
          dislikes: input.dislikes,
          likes: input.likes,
          notes: input.notes ?? null,
          age_years: input.ageYears ?? null,
        })
        .eq('id', id)
        .eq('owner_user_id', userId);
      if (error) throw new Error(formatSupabaseNetworkError(error));
      return id;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey }),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      if (!userId) throw new Error('Sign in required');
      const sb = getSupabase();
      const { error } = await sb
        .from('member_profiles')
        .delete()
        .eq('id', id)
        .eq('owner_user_id', userId);
      if (error) throw new Error(formatSupabaseNetworkError(error));
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey }),
  });

  return {
    profiles: query.data ?? [],
    isLoading: query.isLoading,
    error: query.error,
    refetch: () => query.refetch(),
    createProfile: (input: MemberProfileInput) => createMutation.mutateAsync(input),
    updateProfile: (id: string, input: MemberProfileInput) => updateMutation.mutateAsync({ id, input }),
    deleteProfile: (id: string) => deleteMutation.mutateAsync(id),
    isSaving: createMutation.isPending || updateMutation.isPending,
    isDeleting: deleteMutation.isPending,
  };
}
