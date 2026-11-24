-- Dinner Share privacy hardening.
--
-- 1. Invite codes: 8 symbols from a 32-symbol alphabet without I, O, 0 and 1,
--    drawn from gen_random_bytes (40 bits). The old code was 6 digits from
--    random(), which several accounts could guess despite the per-user join
--    throttle. Active 6-digit codes keep working until they expire (24h).
-- 2. Column-level read: the old migration revoked only invite_code, but a
--    table-level SELECT grant still covered it. Revoke the table and grant
--    the columns the client reads.
-- 3. No direct UPDATE: the host could extend expires_at, reopen a share or
--    pick an invite code. Ending a share is a DELETE; expiry is written by the
--    dinner-share function with the service role.
-- 4. A share holds at most 8 people, host included.

revoke all on table public.dinner_shares from anon, authenticated;
-- A column added later is not readable by clients until it gets its own grant.
grant select (id, host_user_id, status, expires_at, created_at, updated_at)
  on table public.dinner_shares to authenticated;
grant delete on table public.dinner_shares to authenticated;

drop policy if exists dinner_shares_update_own on public.dinner_shares;

create or replace function public.create_dinner_share_atomic(
  p_host_user_id uuid,
  p_expires_at timestamptz,
  p_month_start timestamptz,
  p_monthly_limit integer
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  -- 32 symbols, so (byte & 31) picks each one with equal probability.
  c_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_share_id uuid;
  v_code text;
  v_bytes bytea;
  v_used bigint;
begin
  if p_host_user_id is null or p_expires_at is null or p_expires_at <= now() then
    raise exception 'invalid_share_request' using errcode = '22023';
  end if;
  if p_monthly_limit is not null and p_month_start is null then
    raise exception 'invalid_share_request' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext(p_host_user_id::text),
    pg_catalog.hashtext('dinner_share')
  );

  if p_monthly_limit is not null then
    select count(*) into v_used
    from public.dinner_share_quota_ledger
    where user_id = p_host_user_id
      and created_at >= p_month_start;
    if v_used >= p_monthly_limit then
      raise exception 'dinner_share_quota_exceeded'
        using errcode = 'P0001',
              detail = jsonb_build_object('monthly', v_used, 'limit', p_monthly_limit)::text;
    end if;
  end if;

  for i in 1..10 loop
    v_bytes := extensions.gen_random_bytes(8);
    v_code := '';
    for j in 0..7 loop
      v_code := v_code || substr(c_alphabet, (get_byte(v_bytes, j) & 31) + 1, 1);
    end loop;
    begin
      insert into public.dinner_shares (host_user_id, invite_code, status, expires_at)
      values (p_host_user_id, v_code, 'active', p_expires_at)
      returning id into v_share_id;

      insert into public.dinner_share_members (share_id, user_id)
      values (v_share_id, p_host_user_id);

      insert into public.dinner_share_quota_ledger (user_id, share_id, action)
      values (p_host_user_id, v_share_id, 'create');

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
  p_invite_code text,
  p_month_start timestamptz,
  p_monthly_limit integer
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  c_member_cap constant integer := 8;
  v_code text := upper(trim(coalesce(p_invite_code, '')));
  v_share public.dinner_shares%rowtype;
  v_used bigint;
begin
  -- 6 digits: legacy codes created before this migration, valid until expiry.
  if p_guest_user_id is null
     or v_code !~ '^([A-HJ-NP-Z2-9]{8}|[0-9]{6})$' then
    raise exception 'invalid_invite_code' using errcode = '22023';
  end if;
  if p_monthly_limit is not null and p_month_start is null then
    raise exception 'invalid_invite_code' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext(p_guest_user_id::text),
    pg_catalog.hashtext('dinner_share')
  );

  -- The row lock also serializes concurrent joins for the member cap.
  select * into v_share
  from public.dinner_shares
  where invite_code = v_code
  for update;

  if not found then raise exception 'invite_not_found'; end if;
  if v_share.status <> 'active' then raise exception 'share_ended'; end if;
  if v_share.expires_at <= now() then raise exception 'invite_expired'; end if;
  if v_share.host_user_id = p_guest_user_id then
    raise exception 'cannot_join_own_share';
  end if;

  if not exists (
    select 1
    from public.dinner_share_members
    where share_id = v_share.id
      and user_id = p_guest_user_id
  ) and (
    select count(*)
    from public.dinner_share_members
    where share_id = v_share.id
  ) >= c_member_cap then
    raise exception 'share_full';
  end if;

  -- A repeat join of the same share must not consume another monthly slot.
  if exists (
    select 1
    from public.dinner_share_quota_ledger
    where user_id = p_guest_user_id
      and share_id = v_share.id
      and action = 'join'
  ) then
    insert into public.dinner_share_members (share_id, user_id)
    values (v_share.id, p_guest_user_id)
    on conflict (share_id, user_id) do nothing;
    return v_share.id;
  end if;

  if p_monthly_limit is not null then
    select count(*) into v_used
    from public.dinner_share_quota_ledger
    where user_id = p_guest_user_id
      and created_at >= p_month_start;
    if v_used >= p_monthly_limit then
      raise exception 'dinner_share_quota_exceeded'
        using errcode = 'P0001',
              detail = jsonb_build_object('monthly', v_used, 'limit', p_monthly_limit)::text;
    end if;
  end if;

  insert into public.dinner_share_members (share_id, user_id)
  values (v_share.id, p_guest_user_id)
  on conflict (share_id, user_id) do nothing;

  insert into public.dinner_share_quota_ledger (user_id, share_id, action)
  values (p_guest_user_id, v_share.id, 'join');

  return v_share.id;
end;
$$;

revoke all on function public.create_dinner_share_atomic(uuid, timestamptz, timestamptz, integer)
  from public, anon, authenticated;
revoke all on function public.join_dinner_share_atomic(uuid, text, timestamptz, integer)
  from public, anon, authenticated;

grant execute on function public.create_dinner_share_atomic(uuid, timestamptz, timestamptz, integer)
  to service_role;
grant execute on function public.join_dinner_share_atomic(uuid, text, timestamptz, integer)
  to service_role;

notify pgrst, 'reload schema';
