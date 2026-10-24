-- Atomic usage reservation. Counting and the pending insert share one
-- transaction-scoped advisory lock so parallel requests cannot all pass a
-- limit that is one slot from full. pending, succeeded, and failed all count.
-- Rows written before this migration default to succeeded.

alter table public.meal_generations
  add column status text not null default 'succeeded'
  constraint meal_generations_status_check check (status in ('pending', 'succeeded', 'failed'));

comment on column public.meal_generations.status is
  'pending, succeeded, and failed all count toward quota. Pre-existing rows default to succeeded.';

alter table public.receipt_scans
  add column status text not null default 'succeeded'
  constraint receipt_scans_status_check check (status in ('pending', 'succeeded', 'failed'));

comment on column public.receipt_scans.status is
  'pending, succeeded, and failed all count toward quota. Pre-existing rows default to succeeded.';

comment on table public.meal_generations is
  'AI usage log. reserve_metered_usage inserts a pending row under an advisory lock before model work.';

-- Dinner-share create/join meter. No foreign key to dinner_shares: leaving a
-- session or deleting the share must not erase the monthly count.
create table public.dinner_share_quota_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  share_id uuid not null,
  action text not null constraint dinner_share_quota_ledger_action_check check (action in ('create', 'join')),
  created_at timestamptz not null default now(),
  constraint dinner_share_quota_ledger_user_share_action_key unique (user_id, share_id, action)
);

create index dinner_share_quota_ledger_user_created_idx
  on public.dinner_share_quota_ledger (user_id, created_at desc);

comment on table public.dinner_share_quota_ledger is
  'One row per dinner-share create, and per guest join of a distinct share. Leave and share delete do not remove rows.';

alter table public.dinner_share_quota_ledger enable row level security;

revoke all on table public.dinner_share_quota_ledger from public, anon, authenticated;

create or replace function public.reserve_metered_usage(
  p_user_id uuid,
  p_meter text,
  p_plan_tier text,
  p_day_start timestamptz,
  p_week_start timestamptz,
  p_month_start timestamptz,
  p_daily_limit integer,
  p_weekly_limit integer,
  p_monthly_limit integer,
  p_family_monthly_limit integer,
  p_uses_family_context boolean,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing record;
  v_found boolean := false;
  v_daily bigint;
  v_weekly bigint;
  v_monthly bigint;
  v_family bigint;
  v_id uuid;
  v_key text := nullif(p_idempotency_key, '');
begin
  if p_user_id is null or p_meter not in ('meal_generation', 'receipt_scan') then
    raise exception 'invalid_reservation' using errcode = '22023';
  end if;
  if p_plan_tier is null or p_plan_tier not in ('free', 'premium') then
    raise exception 'invalid_reservation' using errcode = '22023';
  end if;

  -- Two-key transaction lock: (user, meter). Released on commit or rollback.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext(p_user_id::text),
    pg_catalog.hashtext(p_meter)
  );

  if p_meter = 'meal_generation' and v_key is not null then
    select id, status, recipe_id
      into v_existing
    from public.meal_generations
    where user_id = p_user_id
      and idempotency_key = v_key
    for update;
    v_found := found;
  end if;

  if not v_found then
    if p_meter = 'meal_generation' and p_daily_limit is not null then
      if p_day_start is null then
        raise exception 'invalid_reservation' using errcode = '22023';
      end if;
      select count(*) into v_daily
      from public.meal_generations
      where user_id = p_user_id
        and created_at >= p_day_start;
      if v_daily >= p_daily_limit then
        return jsonb_build_object(
          'outcome', 'quota_exceeded',
          'error', 'daily_quota_exceeded',
          'daily', v_daily,
          'limit', p_daily_limit
        );
      end if;
    end if;

    if p_meter = 'receipt_scan' and p_weekly_limit is not null then
      if p_week_start is null then
        raise exception 'invalid_reservation' using errcode = '22023';
      end if;
      select count(*) into v_weekly
      from public.receipt_scans
      where user_id = p_user_id
        and created_at >= p_week_start;
      if v_weekly >= p_weekly_limit then
        return jsonb_build_object(
          'outcome', 'quota_exceeded',
          'error', 'weekly_quota_exceeded',
          'weekly', v_weekly,
          'limit', p_weekly_limit
        );
      end if;
    end if;

    if p_monthly_limit is not null then
      if p_month_start is null then
        raise exception 'invalid_reservation' using errcode = '22023';
      end if;
      if p_meter = 'meal_generation' then
        select count(*) into v_monthly
        from public.meal_generations
        where user_id = p_user_id
          and created_at >= p_month_start;
      else
        select count(*) into v_monthly
        from public.receipt_scans
        where user_id = p_user_id
          and created_at >= p_month_start;
      end if;
      if v_monthly >= p_monthly_limit then
        return jsonb_build_object(
          'outcome', 'quota_exceeded',
          'error', 'monthly_quota_exceeded',
          'monthly', v_monthly,
          'limit', p_monthly_limit
        );
      end if;
    end if;

    if p_meter = 'meal_generation'
       and coalesce(p_uses_family_context, false)
       and p_family_monthly_limit is not null then
      if p_month_start is null then
        raise exception 'invalid_reservation' using errcode = '22023';
      end if;
      select count(*) into v_family
      from public.meal_generations
      where user_id = p_user_id
        and created_at >= p_month_start
        and uses_family_context = true;
      if v_family >= p_family_monthly_limit then
        return jsonb_build_object(
          'outcome', 'quota_exceeded',
          'error', 'family_filtered_quota_exceeded',
          'monthly', v_family,
          'limit', p_family_monthly_limit
        );
      end if;
    end if;

    begin
      if p_meter = 'meal_generation' then
        insert into public.meal_generations (
          user_id,
          plan_tier,
          idempotency_key,
          uses_family_context,
          status
        ) values (
          p_user_id,
          p_plan_tier,
          v_key,
          coalesce(p_uses_family_context, false),
          'pending'
        )
        returning id into v_id;
      else
        insert into public.receipt_scans (
          user_id,
          plan_tier,
          item_count,
          cached,
          status
        ) values (
          p_user_id,
          p_plan_tier,
          0,
          false,
          'pending'
        )
        returning id into v_id;
      end if;

      return jsonb_build_object('outcome', 'reserved', 'id', v_id);
    exception
      when unique_violation then
        select id, status, recipe_id
          into v_existing
        from public.meal_generations
        where user_id = p_user_id
          and idempotency_key = v_key;
        if not found then
          raise;
        end if;
        v_found := true;
    end;
  end if;

  if v_existing.status = 'succeeded' then
    return jsonb_build_object(
      'outcome', 'replay',
      'id', v_existing.id,
      'recipe_id', v_existing.recipe_id
    );
  elsif v_existing.status = 'pending' then
    return jsonb_build_object(
      'outcome', 'in_progress',
      'id', v_existing.id
    );
  else
    return jsonb_build_object(
      'outcome', 'existing_failed',
      'id', v_existing.id
    );
  end if;
end;
$$;

comment on function public.reserve_metered_usage(
  uuid, text, text, timestamptz, timestamptz, timestamptz, integer, integer, integer, integer, boolean, text
) is
  'Lock (user, meter), count pending/succeeded/failed rows in the windows supplied by the caller, and insert one pending row. service_role only.';

revoke all on function public.reserve_metered_usage(
  uuid, text, text, timestamptz, timestamptz, timestamptz, integer, integer, integer, integer, boolean, text
) from public, anon, authenticated;

grant execute on function public.reserve_metered_usage(
  uuid, text, text, timestamptz, timestamptz, timestamptz, integer, integer, integer, integer, boolean, text
) to service_role;

-- Quota check, ledger insert, and the share write commit or roll back together.
drop function if exists public.create_dinner_share_atomic(uuid, timestamptz);
drop function if exists public.join_dinner_share_atomic(uuid, text);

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
  v_share_id uuid;
  v_code text;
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
    v_code := lpad(floor(random() * 1000000)::int::text, 6, '0');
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
  v_share public.dinner_shares%rowtype;
  v_used bigint;
begin
  if p_guest_user_id is null or p_invite_code is null
     or length(trim(p_invite_code)) <> 6 then
    raise exception 'invalid_invite_code' using errcode = '22023';
  end if;
  if p_monthly_limit is not null and p_month_start is null then
    raise exception 'invalid_invite_code' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext(p_guest_user_id::text),
    pg_catalog.hashtext('dinner_share')
  );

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
