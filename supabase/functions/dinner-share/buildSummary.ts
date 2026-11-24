import { createClient } from 'jsr:@supabase/supabase-js@2';

type Admin = ReturnType<typeof createClient>;

const DISPLAY_NAME_MAX = 80;

// The service client is untyped, so rows are declared here.
type ShareRow = {
  id: string;
  status: string;
  invite_code: string;
  host_user_id: string;
  expires_at: string | null;
  created_at: string;
};
type PreferenceRow = { user_id: string; diet_tags: string[] | null; allergens: string[] | null };
type AccountProfileRow = { id: string; display_name: string | null };
type MemberProfileRow = {
  id: string;
  display_name: string;
  kind: string;
  allergies: string[] | null;
  dislikes: string[] | null;
  likes: string[] | null;
  owner_user_id: string;
};

type MergedSummary = {
  allergens: string[];
  diet_tags: string[];
  dislikes: string[];
  likes: string[];
};

/** Partners see a name, never an email or one person's own allergy list. */
type MemberSummary = {
  user_id: string;
  display_name: string | null;
};

type SharedProfileSummary = Pick<MemberProfileRow, 'id' | 'display_name' | 'kind' | 'owner_user_id'>;

export type ShareSummaryResponse = {
  share: ShareRow;
  members: MemberSummary[];
  profiles: SharedProfileSummary[];
  merged: MergedSummary;
};

function displayName(raw: string | null | undefined): string | null {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  return trimmed ? trimmed.slice(0, DISPLAY_NAME_MAX) : null;
}

function sortedUnique(values: Array<string[] | null | undefined>): string[] {
  return Array.from(new Set(values.flatMap((list) => list ?? []))).sort();
}

export async function buildSummary(admin: Admin, shareId: string): Promise<ShareSummaryResponse> {
  const { data: shareData, error: shareError } = await admin
    .from('dinner_shares')
    .select('id, status, invite_code, host_user_id, expires_at, created_at')
    .eq('id', shareId)
    .single();
  const share = shareData as ShareRow | null;
  if (shareError || !share) throw new Error('share_not_found');

  const { data: memberRows, error: membersError } = await admin
    .from('dinner_share_members')
    .select('user_id')
    .eq('share_id', shareId);
  if (membersError) throw membersError;

  const memberIds = Array.from(new Set([
    share.host_user_id,
    ...((memberRows ?? []) as Array<{ user_id: string }>).map((m) => m.user_id),
  ]));

  const [prefResult, accountResult, shareProfileResult] = await Promise.all([
    admin.from('preferences').select('user_id, diet_tags, allergens').in('user_id', memberIds),
    admin.from('profiles').select('id, display_name').in('id', memberIds),
    admin.from('dinner_share_profiles').select('profile_id').eq('share_id', shareId),
  ]);
  if (prefResult.error) throw prefResult.error;
  if (accountResult.error) throw accountResult.error;
  if (shareProfileResult.error) throw shareProfileResult.error;

  const prefRows = (prefResult.data ?? []) as PreferenceRow[];
  const accountRows = (accountResult.data ?? []) as AccountProfileRow[];
  const profileIds = ((shareProfileResult.data ?? []) as Array<{ profile_id: string }>).map((r) => r.profile_id);

  let profiles: MemberProfileRow[] = [];
  if (profileIds.length > 0) {
    const { data: profileRows, error: profileError } = await admin
      .from('member_profiles')
      .select('id, display_name, kind, allergies, dislikes, likes, owner_user_id')
      .in('id', profileIds);
    if (profileError) throw profileError;
    profiles = (profileRows ?? []) as MemberProfileRow[];
  }

  const members: MemberSummary[] = memberIds.map((id) => ({
    user_id: id,
    display_name: displayName(accountRows.find((row) => row.id === id)?.display_name),
  }));

  return {
    share: {
      id: share.id,
      status: share.status,
      invite_code: share.invite_code,
      host_user_id: share.host_user_id,
      expires_at: share.expires_at,
      created_at: share.created_at,
    },
    members,
    profiles: profiles.map((p) => ({
      id: p.id,
      display_name: p.display_name,
      kind: p.kind,
      owner_user_id: p.owner_user_id,
    })),
    merged: {
      // Profile allergies (e.g. a child's) count as shared allergens too.
      allergens: sortedUnique([...prefRows.map((p) => p.allergens), ...profiles.map((p) => p.allergies)]),
      diet_tags: sortedUnique(prefRows.map((p) => p.diet_tags)),
      dislikes: sortedUnique(profiles.map((p) => p.dislikes)),
      likes: sortedUnique(profiles.map((p) => p.likes)),
    },
  };
}
