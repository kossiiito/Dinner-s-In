import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useAuthSession } from '@/features/auth/hooks/useAuthSession';
import { track } from '@/shared/analytics/analytics';
import {
  formatSupabaseNetworkError,
  getSupabase,
  getSupabaseConfigError,
} from '@/shared/api/supabase';

import type { DinnerShareSummary } from '../types';

type EdgeSummaryResponse = {
  share: {
    id: string;
    status: 'active' | 'ended';
    invite_code: string;
    host_user_id: string;
    expires_at: string | null;
    created_at: string;
  };
  members: Array<{ user_id: string; display_name: string | null }>;
  profiles: Array<{
    id: string;
    display_name: string;
    kind: string;
    owner_user_id: string;
  }>;
  merged: { allergens: string[]; diet_tags: string[]; dislikes: string[]; likes: string[] };
};

type EdgeErrorResponse = {
  error?: unknown;
  message?: unknown;
  code?: unknown;
  request_id?: unknown;
};

function edgeErrorMessage(raw: EdgeErrorResponse | null, fallback: string): string {
  const message =
    typeof raw?.error === 'string' && raw.error.trim()
      ? raw.error
      : typeof raw?.message === 'string' && raw.message.trim()
        ? raw.message
        : fallback;
  const code = typeof raw?.code === 'string' && raw.code.trim() ? ` [${raw.code}]` : '';
  const requestId =
    typeof raw?.request_id === 'string' && raw.request_id.trim()
      ? ` (request ${raw.request_id})`
      : '';
  return `${message}${code}${requestId}`;
}

type StatusError = Error & { status?: number };

function withShareEndedStatus(message: string, status: number | undefined): Error {
  const error = new Error(message) as StatusError;
  if (status === 410) error.status = 410;
  return error;
}

function isShareEndedError(error: unknown): boolean {
  return error instanceof Error && (error as StatusError).status === 410;
}

type PostgrestWriteError = { code?: string; message?: string };

function throwShareWriteError(error: PostgrestWriteError): never {
  const detail = new Error(error.message?.trim() || 'Request failed');
  throw new Error(formatSupabaseNetworkError(detail));
}

function fromEdgeSummary(raw: EdgeSummaryResponse): DinnerShareSummary {
  return {
    share: {
      id: raw.share.id,
      status: raw.share.status,
      inviteCode: raw.share.invite_code,
      hostUserId: raw.share.host_user_id,
      expiresAt: raw.share.expires_at,
      createdAt: raw.share.created_at,
    },
    members: raw.members.map((m) => ({
      userId: m.user_id,
      displayName: m.display_name ?? null,
    })),
    profiles: raw.profiles.map((p) => ({
      id: p.id,
      displayName: p.display_name,
      kind: p.kind as DinnerShareSummary['profiles'][number]['kind'],
      ownerUserId: p.owner_user_id,
    })),
    merged: {
      allergens: raw.merged.allergens ?? [],
      dietTags: raw.merged.diet_tags ?? [],
      dislikes: raw.merged.dislikes ?? [],
      likes: raw.merged.likes ?? [],
    },
  };
}

async function invokeDinnerShare(body: Record<string, unknown>): Promise<EdgeSummaryResponse> {
  const configError = getSupabaseConfigError();
  if (configError) throw new Error(configError);

  try {
    const sb = getSupabase();
    const { data, error } = await sb.functions.invoke('dinner-share', { body });

    if (error) {
      const fnError = error as { message?: string; context?: Response };
      const response = fnError.context;
      const status = typeof response?.status === 'number' ? response.status : undefined;
      if (response && typeof response.clone === 'function') {
        let parsed: EdgeErrorResponse | null = null;
        try {
          parsed = (await response.clone().json()) as EdgeErrorResponse;
        } catch {
          // A non-JSON response falls through to the SDK error message.
        }
        if (parsed) {
          throw withShareEndedStatus(
            edgeErrorMessage(parsed, fnError.message ?? 'Request failed'),
            status,
          );
        }
      }
      const statusLabel = status && status > 0 ? ` (HTTP ${status})` : '';
      throw withShareEndedStatus(`${fnError.message ?? 'Request failed'}${statusLabel}`, status);
    }
    if (data?.error) {
      throw new Error(edgeErrorMessage(data as EdgeErrorResponse, 'Request failed'));
    }
    return data as EdgeSummaryResponse;
  } catch (error) {
    const wrapped = new Error(formatSupabaseNetworkError(error));
    if (isShareEndedError(error)) (wrapped as StatusError).status = 410;
    throw wrapped;
  }
}

export function useDinnerShare() {
  const { userId, isLoading: isAuthLoading } = useAuthSession();
  const qc = useQueryClient();
  const activeShareKey = ['dinnerShareActive', userId ?? 'anonymous'];

  const activeShareQuery = useQuery({
    queryKey: activeShareKey,
    queryFn: async (): Promise<{ id: string } | null> => {
      if (!userId) return null;
      const sb = getSupabase();
      const { data, error } = await sb
        .from('dinner_share_members')
        .select('share_id, dinner_shares!inner(id,status,expires_at)')
        .eq('user_id', userId)
        .eq('dinner_shares.status', 'active')
        .gt('dinner_shares.expires_at', new Date().toISOString())
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data ? { id: data.share_id as string } : null;
    },
    enabled: Boolean(userId) && !isAuthLoading,
  });

  const activeShareId = activeShareQuery.data?.id ?? null;

  const summaryQuery = useQuery({
    queryKey: ['dinnerShareSummary', activeShareId ?? 'none'],
    queryFn: async (): Promise<DinnerShareSummary | null> => {
      if (!activeShareId) return null;
      try {
        const raw = await invokeDinnerShare({ action: 'summary', share_id: activeShareId });
        return fromEdgeSummary(raw);
      } catch (error) {
        if (!isShareEndedError(error)) throw error;
        void qc.invalidateQueries({ queryKey: activeShareKey });
        return null;
      }
    },
    enabled: Boolean(activeShareId),
  });

  const invalidateAll = () => {
    void qc.invalidateQueries({ queryKey: activeShareKey });
    void qc.invalidateQueries({ queryKey: ['dinnerShareSummary'] });
  };

  const createMutation = useMutation({
    mutationFn: async (): Promise<DinnerShareSummary> => fromEdgeSummary(await invokeDinnerShare({ action: 'create' })),
    onSuccess: () => {
      track({ name: 'dinner_share_created', props: {} });
      invalidateAll();
    },
  });

  const joinMutation = useMutation({
    mutationFn: async (inviteCode: string): Promise<DinnerShareSummary> =>
      fromEdgeSummary(await invokeDinnerShare({ action: 'join', invite_code: inviteCode })),
    onSuccess: () => {
      track({ name: 'dinner_share_joined', props: {} });
      invalidateAll();
    },
  });

  const leaveMutation = useMutation({
    mutationFn: async (shareId: string) => {
      if (!userId) throw new Error('Sign in required');
      const sb = getSupabase();
      const { data, error: roleError } = await sb
        .from('dinner_shares')
        .select('host_user_id')
        .eq('id', shareId)
        .maybeSingle();
      if (roleError) throw new Error(formatSupabaseNetworkError(roleError));
      if (data?.host_user_id === userId) {
        const { error } = await sb.from('dinner_shares').delete().eq('id', shareId).eq('host_user_id', userId);
        if (error) throw new Error(formatSupabaseNetworkError(error));
        return;
      }
      const { error: profileError } = await sb
        .from('dinner_share_profiles')
        .delete()
        .eq('share_id', shareId)
        .eq('added_by', userId);
      if (profileError) throw new Error(formatSupabaseNetworkError(profileError));
      const { error } = await sb
        .from('dinner_share_members')
        .delete()
        .eq('share_id', shareId)
        .eq('user_id', userId);
      if (error) throw new Error(formatSupabaseNetworkError(error));
    },
    onSuccess: invalidateAll,
  });

  const endMutation = useMutation({
    mutationFn: async (shareId: string) => {
      if (!userId) throw new Error('Sign in required');
      const sb = getSupabase();
      const { error } = await sb.from('dinner_shares').delete().eq('id', shareId).eq('host_user_id', userId);
      if (error) throw new Error(formatSupabaseNetworkError(error));
    },
    onSuccess: invalidateAll,
  });

  const attachProfileMutation = useMutation({
    mutationFn: async ({ shareId, profileId }: { shareId: string; profileId: string }) => {
      if (!userId) throw new Error('Sign in required');
      const sb = getSupabase();
      const { error } = await sb
        .from('dinner_share_profiles')
        .insert({ share_id: shareId, profile_id: profileId, added_by: userId });
      // 23505: this profile is already attached to the share.
      if (error && error.code !== '23505') throwShareWriteError(error);
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['dinnerShareSummary'] }),
  });

  const detachProfileMutation = useMutation({
    mutationFn: async ({ shareId, profileId }: { shareId: string; profileId: string }) => {
      const sb = getSupabase();
      const { error } = await sb
        .from('dinner_share_profiles')
        .delete()
        .eq('share_id', shareId)
        .eq('profile_id', profileId);
      if (error) throwShareWriteError(error);
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['dinnerShareSummary'] }),
  });

  return {
    activeShareId,
    isLoadingActive: activeShareQuery.isLoading,
    activeShareError: activeShareQuery.error,
    summary: summaryQuery.data ?? null,
    isLoadingSummary: summaryQuery.isLoading,
    summaryError: summaryQuery.error,
    refetch: () =>
      Promise.all([activeShareQuery.refetch(), activeShareId ? summaryQuery.refetch() : null]),
    createShare: () => createMutation.mutateAsync(),
    isCreating: createMutation.isPending,
    joinShare: (code: string) => joinMutation.mutateAsync(code),
    isJoining: joinMutation.isPending,
    leaveShare: (shareId: string) => leaveMutation.mutateAsync(shareId),
    endShare: (shareId: string) => endMutation.mutateAsync(shareId),
    isLeavingOrEnding: leaveMutation.isPending || endMutation.isPending,
    attachProfile: (shareId: string, profileId: string) =>
      attachProfileMutation.mutateAsync({ shareId, profileId }),
    detachProfile: (shareId: string, profileId: string) =>
      detachProfileMutation.mutateAsync({ shareId, profileId }),
  };
}
