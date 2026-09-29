-- Freemium quota support: track family-filtered AI generations + enforce free child profile cap.

alter table public.meal_generations
  add column if not exists uses_family_context boolean not null default false;

comment on column public.meal_generations.uses_family_context is
  'True when the generation used child/baby profile restrictions and/or an active dinner-share session.';

create index if not exists meal_generations_family_context_idx
  on public.meal_generations (user_id, created_at desc)
  where uses_family_context = true;

-- Free tier: max 1 member_profile per owner unless they have an active Premium subscription.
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

drop trigger if exists member_profiles_limit_insert on public.member_profiles;
create trigger member_profiles_limit_insert
before insert on public.member_profiles
for each row execute function public.enforce_member_profile_limit();
