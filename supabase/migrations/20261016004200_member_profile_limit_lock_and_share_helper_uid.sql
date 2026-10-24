-- Free profile inserts lock the owner before the count, so two parallel
-- inserts cannot both observe zero rows. Dinner-share helpers stay
-- SECURITY DEFINER for RLS, but an authenticated caller may only ask
-- about auth.uid(). Policies keep passing auth.uid().

create or replace function public.enforce_member_profile_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  existing_count int;
  is_premium boolean;
begin
  -- Same owner, any parallel insert: both must not count zero committed rows.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext(NEW.owner_user_id::text),
    pg_catalog.hashtext('member_profile_limit')
  );

  select count(*) into existing_count
  from public.member_profiles
  where owner_user_id = NEW.owner_user_id;

  if existing_count >= 1 then
    select exists (
      select 1
      from public.subscriptions s
      where s.user_id = NEW.owner_user_id
        and s.status in ('active', 'grace')
        and (s.expires_at is null or s.expires_at > now())
    ) into is_premium;

    if not is_premium then
      raise exception 'profile_limit_exceeded'
        using errcode = 'P0001';
    end if;
  end if;

  return NEW;
end;
$$;

comment on function public.enforce_member_profile_limit() is
  'Free tier: at most 1 member_profile per owner unless Premium (active or grace, unexpired). Locks that owner for the transaction before counting.';

create or replace function public.dinner_share_is_member(uid uuid, target_share_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select coalesce(
    uid = auth.uid()
    and exists (
      select 1
      from public.dinner_share_members
      where share_id = target_share_id
        and user_id = uid
    ),
    false
  );
$$;

create or replace function public.dinner_share_is_host(uid uuid, target_share_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select coalesce(
    uid = auth.uid()
    and exists (
      select 1
      from public.dinner_shares
      where id = target_share_id
        and host_user_id = uid
    ),
    false
  );
$$;

create or replace function public.dinner_share_profile_owned_by(uid uuid, target_profile_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select coalesce(
    uid = auth.uid()
    and exists (
      select 1
      from public.member_profiles
      where id = target_profile_id
        and owner_user_id = uid
    ),
    false
  );
$$;

create or replace function public.dinner_share_is_active_participant(uid uuid, target_share_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select coalesce(
    uid = auth.uid()
    and exists (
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
    ),
    false
  );
$$;

comment on function public.dinner_share_is_member(uuid, uuid) is
  'True only when uid is auth.uid() and that user is a member of the share.';

comment on function public.dinner_share_is_host(uuid, uuid) is
  'True only when uid is auth.uid() and that user hosts the share.';

comment on function public.dinner_share_profile_owned_by(uuid, uuid) is
  'True only when uid is auth.uid() and that user owns the profile.';

comment on function public.dinner_share_is_active_participant(uuid, uuid) is
  'True only when uid is auth.uid() and that user is host or member of an active unexpired share.';
