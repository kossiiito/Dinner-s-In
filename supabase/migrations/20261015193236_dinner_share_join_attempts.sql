-- Join guesses are counted here, then the transaction commits, and only
-- then may the caller run join_dinner_share_atomic. A wrong code raises
-- inside that function and rolls the whole join back, so an attempt row
-- written there would vanish. This counter is not the monthly ledger:
-- a miss does not spend a free-plan create/join, and Premium is not exempt.

create table public.dinner_share_join_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

create index dinner_share_join_attempts_user_created_idx
  on public.dinner_share_join_attempts (user_id, created_at desc);

comment on table public.dinner_share_join_attempts is
  'One row per dinner-share join attempt in the last 15 minutes. Eight are allowed. The ninth is refused. Rows are not monthly quota.';

alter table public.dinner_share_join_attempts enable row level security;

revoke all on table public.dinner_share_join_attempts from public, anon, authenticated;

create or replace function public.record_dinner_share_join_attempt(p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_recent bigint;
begin
  if p_user_id is null then
    raise exception 'invalid_join_attempt' using errcode = '22023';
  end if;

  -- Same user, any parallel request: count and insert cannot both pass the 8th slot.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext(p_user_id::text),
    pg_catalog.hashtext('dinner_share_join_attempt')
  );

  select count(*) into v_recent
  from public.dinner_share_join_attempts
  where user_id = p_user_id
    and created_at >= now() - interval '15 minutes';

  if v_recent >= 8 then
    return false;
  end if;

  insert into public.dinner_share_join_attempts (user_id)
  values (p_user_id);

  return true;
end;
$$;

comment on function public.record_dinner_share_join_attempt(uuid) is
  'Lock the user, count join attempts in the last 15 minutes, and insert one row when the count is under 8. Returns false without inserting at 8. service_role only. Does not write dinner_share_quota_ledger.';

revoke all on function public.record_dinner_share_join_attempt(uuid)
  from public, anon, authenticated;

grant execute on function public.record_dinner_share_join_attempt(uuid)
  to service_role;

notify pgrst, 'reload schema';
