-- Free tier: max 1 member profile total (any kind). Premium required to edit profiles.

comment on function public.enforce_member_profile_limit() is
  'Free tier: allows at most 1 member_profile (child, baby, or guest) per owner unless Premium.';

-- Block profile updates for free accounts (insert/delete still allowed within the 1-profile cap).
create or replace function public.enforce_member_profile_edit_premium()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  is_premium boolean;
begin
  select exists (
    select 1
    from public.subscriptions s
    where s.user_id = NEW.owner_user_id
      and s.status in ('active', 'grace')
      and (s.expires_at is null or s.expires_at > now())
  ) into is_premium;

  if not is_premium then
    raise exception 'profile_edit_premium_required'
      using errcode = 'P0001';
  end if;

  return NEW;
end;
$$;

drop trigger if exists member_profiles_premium_update on public.member_profiles;
create trigger member_profiles_premium_update
before update on public.member_profiles
for each row execute function public.enforce_member_profile_edit_premium();
