-- Guests may attach and detach their own child profile on a share they still
-- belong to. Membership alone is not enough: the share must be active and
-- unexpired. Helpers are SECURITY DEFINER so the policies do not re-enter RLS.

create or replace function public.dinner_share_profile_owned_by(uid uuid, target_profile_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.member_profiles
    where id = target_profile_id
      and owner_user_id = uid
  );
$$;

create or replace function public.dinner_share_is_active_participant(uid uuid, target_share_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.dinner_shares share
    where share.id = target_share_id
      and share.status = 'active'
      and share.expires_at > now()
      and (
        share.host_user_id = uid
        or exists (
          select 1
          from public.dinner_share_members member
          where member.share_id = share.id
            and member.user_id = uid
        )
      )
  );
$$;

revoke all on function public.dinner_share_profile_owned_by(uuid, uuid) from public, anon;
revoke all on function public.dinner_share_is_active_participant(uuid, uuid) from public, anon;
grant execute on function public.dinner_share_profile_owned_by(uuid, uuid) to authenticated;
grant execute on function public.dinner_share_is_active_participant(uuid, uuid) to authenticated;

drop policy if exists dinner_share_profiles_insert on public.dinner_share_profiles;
create policy dinner_share_profiles_insert on public.dinner_share_profiles
  for insert with check (
    added_by = auth.uid()
    and public.dinner_share_profile_owned_by(auth.uid(), profile_id)
    and public.dinner_share_is_active_participant(auth.uid(), share_id)
  );

drop policy if exists dinner_share_profiles_delete on public.dinner_share_profiles;
create policy dinner_share_profiles_delete on public.dinner_share_profiles
  for delete using (
    added_by = auth.uid()
    or public.dinner_share_is_host(auth.uid(), share_id)
  );

notify pgrst, 'reload schema';
