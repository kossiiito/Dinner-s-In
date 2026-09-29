-- Family & allergy sync (Premium): child/baby profiles + multi-adult "share a dinner" sessions.
-- Apply with: supabase db push / supabase migration up

-- ---------------------------------------------------------------------------
-- member_profiles: child/baby/self-extra profiles owned by a user (Premium)
-- ---------------------------------------------------------------------------
create table public.member_profiles (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references public.profiles (id) on delete cascade,
  display_name text not null,
  kind text not null default 'child' check (kind in ('child', 'baby', 'adult_guest', 'self')),
  allergies text[] not null default '{}',
  dislikes text[] not null default '{}',
  likes text[] not null default '{}',
  notes text,
  age_years numeric(4, 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index member_profiles_owner_idx on public.member_profiles (owner_user_id);

comment on table public.member_profiles is
  'Premium: child/baby/guest profiles with allergies+prefs, owned by a parent account. Used to enrich AI suggestion prompts.';

-- ---------------------------------------------------------------------------
-- dinner_shares: a short-lived session linking 2+ adult accounts (Premium)
-- ---------------------------------------------------------------------------
create table public.dinner_shares (
  id uuid primary key default gen_random_uuid(),
  host_user_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'ended')),
  invite_code text not null,
  expires_at timestamptz not null default (now() + interval '24 hours'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint dinner_shares_invite_code_unique unique (invite_code)
);

create index dinner_shares_host_idx on public.dinner_shares (host_user_id);
create index dinner_shares_status_idx on public.dinner_shares (status);

comment on table public.dinner_shares is
  'Premium: "Share a dinner" session — host generates a short invite code, guests join to combine allergy/diet restrictions.';

-- ---------------------------------------------------------------------------
-- dinner_share_members: which users belong to a share
-- ---------------------------------------------------------------------------
create table public.dinner_share_members (
  share_id uuid not null references public.dinner_shares (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (share_id, user_id)
);

create index dinner_share_members_user_idx on public.dinner_share_members (user_id);

-- ---------------------------------------------------------------------------
-- dinner_share_profiles: which member_profiles (e.g. a child) are "active"
-- (included in the combined restriction summary) for a given share
-- ---------------------------------------------------------------------------
create table public.dinner_share_profiles (
  share_id uuid not null references public.dinner_shares (id) on delete cascade,
  profile_id uuid not null references public.member_profiles (id) on delete cascade,
  added_by uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (share_id, profile_id)
);

create index dinner_share_profiles_share_idx on public.dinner_share_profiles (share_id);

-- ---------------------------------------------------------------------------
-- updated_at triggers (reuses public.set_updated_at from initial schema)
-- ---------------------------------------------------------------------------
create trigger member_profiles_set_updated_at
before update on public.member_profiles
for each row execute function public.set_updated_at();

create trigger dinner_shares_set_updated_at
before update on public.dinner_shares
for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Helper (SECURITY DEFINER): user ids that share an *active* dinner_shares
-- session with the given user. Used to extend RLS without recursive policies.
-- ---------------------------------------------------------------------------
create or replace function public.dinner_share_partner_ids(uid uuid)
returns setof uuid
language sql
security definer
stable
set search_path = public
as $$
  select distinct dm2.user_id
  from public.dinner_share_members dm1
  join public.dinner_shares ds on ds.id = dm1.share_id
    and ds.status = 'active'
    and ds.expires_at > now()
  join public.dinner_share_members dm2 on dm2.share_id = dm1.share_id
  where dm1.user_id = uid
    and dm2.user_id <> uid;
$$;

comment on function public.dinner_share_partner_ids is
  'Returns the other user_ids currently connected to uid via an active dinner_shares session. SECURITY DEFINER avoids recursive RLS policies.';

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.member_profiles enable row level security;
alter table public.dinner_shares enable row level security;
alter table public.dinner_share_members enable row level security;
alter table public.dinner_share_profiles enable row level security;

-- member_profiles: owner manages own; active dinner-share partners may read
-- (needed to fold a partner's child allergies into a combined summary).
create policy member_profiles_select on public.member_profiles
  for select using (
    owner_user_id = auth.uid()
    or owner_user_id in (select public.dinner_share_partner_ids(auth.uid()))
  );
create policy member_profiles_insert_own on public.member_profiles
  for insert with check (owner_user_id = auth.uid());
create policy member_profiles_update_own on public.member_profiles
  for update using (owner_user_id = auth.uid());
create policy member_profiles_delete_own on public.member_profiles
  for delete using (owner_user_id = auth.uid());

-- dinner_shares: host + members can read; only host can create/update/close.
-- Note: resolving an invite_code to a share (the "join" step) is done via the
-- dinner-share Edge Function using the service role, since a client cannot be
-- granted an open SELECT on this table without leaking other hosts' sessions.
create policy dinner_shares_select on public.dinner_shares
  for select using (
    host_user_id = auth.uid()
    or exists (
      select 1 from public.dinner_share_members dm
      where dm.share_id = id and dm.user_id = auth.uid()
    )
  );
create policy dinner_shares_insert_own on public.dinner_shares
  for insert with check (false);
create policy dinner_shares_update_own on public.dinner_shares
  for update using (host_user_id = auth.uid())
  with check (host_user_id = auth.uid());
create policy dinner_shares_delete_own on public.dinner_shares
  for delete using (host_user_id = auth.uid());

-- dinner_share_members: self, the host, or a fellow member may read; a user
-- may only insert/delete their own membership row (host removal handled by
-- ending the share, which the client interprets as "kick").
create policy dinner_share_members_select on public.dinner_share_members
  for select using (
    user_id = auth.uid()
    or share_id in (select id from public.dinner_shares where host_user_id = auth.uid())
    or share_id in (select share_id from public.dinner_share_members where user_id = auth.uid())
  );
create policy dinner_share_members_insert_self on public.dinner_share_members
  for insert with check (false);
create policy dinner_share_members_delete_self on public.dinner_share_members
  for delete using (
    user_id = auth.uid()
    or share_id in (select id from public.dinner_shares where host_user_id = auth.uid())
  );

-- dinner_share_profiles: profile owner or any share member may read; only the
-- profile's owner may attach/detach it, and only while they are a member.
create policy dinner_share_profiles_select on public.dinner_share_profiles
  for select using (
    added_by = auth.uid()
    or share_id in (select id from public.dinner_shares where host_user_id = auth.uid())
    or share_id in (select share_id from public.dinner_share_members where user_id = auth.uid())
  );
create policy dinner_share_profiles_insert on public.dinner_share_profiles
  for insert with check (
    added_by = auth.uid()
    and exists (
      select 1 from public.member_profiles mp
      where mp.id = profile_id and mp.owner_user_id = auth.uid()
    )
    and share_id in (select id from public.dinner_shares where host_user_id = auth.uid())
  );
create policy dinner_share_profiles_delete on public.dinner_share_profiles
  for delete using (
    share_id in (select id from public.dinner_shares where host_user_id = auth.uid())
  );

-- Extend `preferences` visibility so active dinner-share partners can read
-- each other's diet_tags/allergens for the combined-restrictions summary.
create policy preferences_select_share_partners on public.preferences
  for select using (user_id in (select public.dinner_share_partner_ids(auth.uid())));

comment on table public.dinner_share_members is
  'Membership rows for an active/ended dinner_shares session.';
comment on table public.dinner_share_profiles is
  'Which member_profiles (e.g. a specific child) are folded into a given dinner_shares combined-restrictions summary.';

-- All membership creation is performed by the authenticated Edge Function.
-- These SECURITY DEFINER functions run in one transaction, so a code cannot
-- produce a half-created session or race two joins.
create or replace function public.create_dinner_share_atomic(
  p_host_user_id uuid,
  p_expires_at timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_share_id uuid;
  v_code text;
begin
  if p_host_user_id is null or p_expires_at <= now() then
    raise exception 'invalid_share_request' using errcode = '22023';
  end if;
  for i in 1..10 loop
    v_code := lpad(floor(random() * 1000000)::int::text, 6, '0');
    begin
      insert into public.dinner_shares(host_user_id, invite_code, status, expires_at)
      values (p_host_user_id, v_code, 'active', p_expires_at)
      returning id into v_share_id;
      insert into public.dinner_share_members(share_id, user_id)
      values (v_share_id, p_host_user_id);
      return v_share_id;
    exception when unique_violation then
      if i = 10 then raise; end if;
    end;
  end loop;
  raise exception 'invite_code_generation_failed';
end;
$$;

create or replace function public.join_dinner_share_atomic(
  p_guest_user_id uuid,
  p_invite_code text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_share public.dinner_shares%rowtype;
begin
  if p_guest_user_id is null or p_invite_code is null
     or length(trim(p_invite_code)) <> 6 then
    raise exception 'invalid_invite_code' using errcode = '22023';
  end if;
  select * into v_share
  from public.dinner_shares
  where invite_code = upper(trim(p_invite_code))
  for update;
  if not found then raise exception 'invite_not_found'; end if;
  if v_share.status <> 'active' then raise exception 'share_ended'; end if;
  if v_share.expires_at <= now() then raise exception 'invite_expired'; end if;
  if v_share.host_user_id = p_guest_user_id then
    raise exception 'cannot_join_own_share';
  end if;
  insert into public.dinner_share_members(share_id, user_id)
  values (v_share.id, p_guest_user_id)
  on conflict (share_id, user_id) do nothing;
  return v_share.id;
end;
$$;

revoke all on function public.create_dinner_share_atomic(uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.join_dinner_share_atomic(uuid, text) from public, anon, authenticated;
grant execute on function public.create_dinner_share_atomic(uuid, timestamptz) to service_role;
grant execute on function public.join_dinner_share_atomic(uuid, text) to service_role;
