-- Fix the dinner-share RLS graph.
--
-- The original policies queried dinner_share_members from a
-- dinner_share_members policy and queried dinner_shares from a
-- dinner_shares policy. Postgres evaluates those nested policies recursively,
-- so the client's initial "find my active share" query can fail with
-- "infinite recursion detected in policy".

create or replace function public.dinner_share_is_member(uid uuid, target_share_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.dinner_share_members
    where share_id = target_share_id
      and user_id = uid
  );
$$;

create or replace function public.dinner_share_is_host(uid uuid, target_share_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.dinner_shares
    where id = target_share_id
      and host_user_id = uid
  );
$$;

revoke all on function public.dinner_share_is_member(uuid, uuid) from public, anon;
revoke all on function public.dinner_share_is_host(uuid, uuid) from public, anon;
grant execute on function public.dinner_share_is_member(uuid, uuid) to authenticated;
grant execute on function public.dinner_share_is_host(uuid, uuid) to authenticated;

drop policy if exists dinner_shares_select on public.dinner_shares;
create policy dinner_shares_select on public.dinner_shares
  for select using (
    public.dinner_share_is_host(auth.uid(), id)
    or public.dinner_share_is_member(auth.uid(), id)
  );

drop policy if exists dinner_share_members_select on public.dinner_share_members;
create policy dinner_share_members_select on public.dinner_share_members
  for select using (
    user_id = auth.uid()
    or public.dinner_share_is_host(auth.uid(), share_id)
    or public.dinner_share_is_member(auth.uid(), share_id)
  );

drop policy if exists dinner_share_members_delete_self on public.dinner_share_members;
create policy dinner_share_members_delete_self on public.dinner_share_members
  for delete using (
    user_id = auth.uid()
    or public.dinner_share_is_host(auth.uid(), share_id)
  );

drop policy if exists dinner_share_profiles_select on public.dinner_share_profiles;
create policy dinner_share_profiles_select on public.dinner_share_profiles
  for select using (
    added_by = auth.uid()
    or public.dinner_share_is_host(auth.uid(), share_id)
    or public.dinner_share_is_member(auth.uid(), share_id)
  );

drop policy if exists dinner_share_profiles_insert on public.dinner_share_profiles;
create policy dinner_share_profiles_insert on public.dinner_share_profiles
  for insert with check (
    added_by = auth.uid()
    and exists (
      select 1
      from public.member_profiles mp
      where mp.id = profile_id
        and mp.owner_user_id = auth.uid()
    )
    and public.dinner_share_is_host(auth.uid(), share_id)
  );

drop policy if exists dinner_share_profiles_delete on public.dinner_share_profiles;
create policy dinner_share_profiles_delete on public.dinner_share_profiles
  for delete using (
    public.dinner_share_is_host(auth.uid(), share_id)
  );
