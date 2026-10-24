-- Single-connection checks for atomic quota reservation.
-- The two-connection race lives in quota_reservation_concurrent.ts.
\set ON_ERROR_STOP on
begin;

insert into auth.users (id, aud, role, email)
values
  ('c4c4c4c4-c4c4-4c4c-8c4c-c4c4c4c4c401', 'authenticated', 'authenticated', 'quota-meal@example.com'),
  ('c4c4c4c4-c4c4-4c4c-8c4c-c4c4c4c4c402', 'authenticated', 'authenticated', 'quota-receipt@example.com'),
  ('c4c4c4c4-c4c4-4c4c-8c4c-c4c4c4c4c403', 'authenticated', 'authenticated', 'quota-idem@example.com'),
  ('c4c4c4c4-c4c4-4c4c-8c4c-c4c4c4c4c404', 'authenticated', 'authenticated', 'quota-family@example.com'),
  ('c4c4c4c4-c4c4-4c4c-8c4c-c4c4c4c4c411', 'authenticated', 'authenticated', 'quota-host@example.com'),
  ('c4c4c4c4-c4c4-4c4c-8c4c-c4c4c4c4c412', 'authenticated', 'authenticated', 'quota-guest@example.com'),
  ('c4c4c4c4-c4c4-4c4c-8c4c-c4c4c4c4c413', 'authenticated', 'authenticated', 'quota-premium@example.com'),
  ('c4c4c4c4-c4c4-4c4c-8c4c-c4c4c4c4c414', 'authenticated', 'authenticated', 'quota-free-host@example.com');

do $$
begin
  begin
    execute 'set local role authenticated';
    perform public.reserve_metered_usage(
      'c4c4c4c4-c4c4-4c4c-8c4c-c4c4c4c4c401'::uuid,
      'meal_generation',
      'free',
      now() - interval '1 day',
      null,
      now() - interval '40 days',
      5,
      null,
      60,
      null,
      false,
      null
    );
    raise exception 'authenticated was able to reserve a meter';
  exception
    when insufficient_privilege then
      null;
  end;
  execute 'reset role';
end $$;

do $$
declare
  v_status text;
  v_first jsonb;
  v_second jsonb;
  v_count int;
begin
  insert into public.meal_generations (user_id, plan_tier)
  values ('c4c4c4c4-c4c4-4c4c-8c4c-c4c4c4c4c401', 'free')
  returning status into v_status;
  if v_status <> 'succeeded' then
    raise exception 'existing-style insert should default to succeeded, got %', v_status;
  end if;
  delete from public.meal_generations where user_id = 'c4c4c4c4-c4c4-4c4c-8c4c-c4c4c4c4c401';

  insert into public.meal_generations (user_id, plan_tier, status, uses_family_context)
  select 'c4c4c4c4-c4c4-4c4c-8c4c-c4c4c4c4c401', 'free', 'failed', false
  from generate_series(1, 5);

  v_first := public.reserve_metered_usage(
    'c4c4c4c4-c4c4-4c4c-8c4c-c4c4c4c4c401'::uuid,
    'meal_generation',
    'free',
    now() - interval '1 day',
    null,
    now() - interval '40 days',
    5,
    null,
    60,
    null,
    false,
    null
  );
  select count(*) into v_count
  from public.meal_generations
  where user_id = 'c4c4c4c4-c4c4-4c4c-8c4c-c4c4c4c4c401';
  if v_first->>'outcome' <> 'quota_exceeded' or (v_first->>'daily')::int <> 5 or v_count <> 5 then
    raise exception 'five failed generations should exceed a daily limit of 5 without a new row, got %, count %', v_first, v_count;
  end if;

  delete from public.meal_generations where user_id = 'c4c4c4c4-c4c4-4c4c-8c4c-c4c4c4c4c401';
  insert into public.meal_generations (user_id, plan_tier, status, uses_family_context)
  select 'c4c4c4c4-c4c4-4c4c-8c4c-c4c4c4c4c401', 'free', 'succeeded', false
  from generate_series(1, 4);

  v_first := public.reserve_metered_usage(
    'c4c4c4c4-c4c4-4c4c-8c4c-c4c4c4c4c401'::uuid,
    'meal_generation',
    'free',
    now() - interval '1 day',
    null,
    now() - interval '40 days',
    5,
    null,
    60,
    null,
    false,
    null
  );
  v_second := public.reserve_metered_usage(
    'c4c4c4c4-c4c4-4c4c-8c4c-c4c4c4c4c401'::uuid,
    'meal_generation',
    'free',
    now() - interval '1 day',
    null,
    now() - interval '40 days',
    5,
    null,
    60,
    null,
    false,
    'second-key'
  );
  select count(*) into v_count
  from public.meal_generations
  where user_id = 'c4c4c4c4-c4c4-4c4c-8c4c-c4c4c4c4c401';
  if v_first->>'outcome' <> 'reserved' or v_second->>'outcome' <> 'quota_exceeded'
     or (v_second->>'daily')::int <> 5 or v_count <> 5 then
    raise exception 'user at 4/5 should take one slot and then exceed, first %, second %, count %', v_first, v_second, v_count;
  end if;

  if (
    select status from public.meal_generations where id = (v_first->>'id')::uuid
  ) <> 'pending' then
    raise exception 'reservation should stay pending until the caller finalizes it';
  end if;
end $$;

do $$
declare
  v_pending jsonb;
  v_again jsonb;
  v_after_fail jsonb;
begin
  v_pending := public.reserve_metered_usage(
    'c4c4c4c4-c4c4-4c4c-8c4c-c4c4c4c4c403'::uuid,
    'meal_generation',
    'free',
    now() - interval '1 day',
    null,
    now() - interval '40 days',
    1,
    null,
    60,
    null,
    false,
    'idem-1'
  );
  v_again := public.reserve_metered_usage(
    'c4c4c4c4-c4c4-4c4c-8c4c-c4c4c4c4c403'::uuid,
    'meal_generation',
    'free',
    now() - interval '1 day',
    null,
    now() - interval '40 days',
    1,
    null,
    60,
    null,
    false,
    'idem-1'
  );
  if v_pending->>'outcome' <> 'reserved' or v_again->>'outcome' <> 'in_progress' then
    raise exception 'same key while pending should not create a second row, got % then %', v_pending, v_again;
  end if;
  if (
    select count(*) from public.meal_generations
    where user_id = 'c4c4c4c4-c4c4-4c4c-8c4c-c4c4c4c4c403'
  ) <> 1 then
    raise exception 'idempotency created more than one row';
  end if;

  update public.meal_generations
  set status = 'failed'
  where id = (v_pending->>'id')::uuid;

  v_after_fail := public.reserve_metered_usage(
    'c4c4c4c4-c4c4-4c4c-8c4c-c4c4c4c4c403'::uuid,
    'meal_generation',
    'free',
    now() - interval '1 day',
    null,
    now() - interval '40 days',
    1,
    null,
    60,
    null,
    false,
    'idem-other'
  );
  if v_after_fail->>'outcome' <> 'quota_exceeded' or (v_after_fail->>'daily')::int <> 1 then
    raise exception 'a failed reservation must still count, got %', v_after_fail;
  end if;

  update public.meal_generations
  set status = 'succeeded'
  where id = (v_pending->>'id')::uuid;
  v_again := public.reserve_metered_usage(
    'c4c4c4c4-c4c4-4c4c-8c4c-c4c4c4c4c403'::uuid,
    'meal_generation',
    'free',
    now() - interval '1 day',
    null,
    now() - interval '40 days',
    5,
    null,
    60,
    null,
    false,
    'idem-1'
  );
  if v_again->>'outcome' <> 'replay' then
    raise exception 'succeeded key should replay, got %', v_again;
  end if;
end $$;

do $$
declare
  v_first jsonb;
  v_second jsonb;
  v_open jsonb;
  v_flag boolean;
begin
  insert into public.meal_generations (user_id, plan_tier, status, uses_family_context)
  select 'c4c4c4c4-c4c4-4c4c-8c4c-c4c4c4c4c404', 'free', 'succeeded', true
  from generate_series(1, 14);

  v_first := public.reserve_metered_usage(
    'c4c4c4c4-c4c4-4c4c-8c4c-c4c4c4c4c404'::uuid,
    'meal_generation',
    'free',
    now() - interval '1 day',
    null,
    now() - interval '40 days',
    40,
    null,
    600,
    15,
    true,
    null
  );
  select uses_family_context into v_flag
  from public.meal_generations
  where id = (v_first->>'id')::uuid;
  v_second := public.reserve_metered_usage(
    'c4c4c4c4-c4c4-4c4c-8c4c-c4c4c4c4c404'::uuid,
    'meal_generation',
    'free',
    now() - interval '1 day',
    null,
    now() - interval '40 days',
    40,
    null,
    600,
    15,
    true,
    null
  );
  if v_first->>'outcome' <> 'reserved' or v_flag is not true
     or v_second->>'error' <> 'family_filtered_quota_exceeded'
     or (v_second->>'monthly')::int <> 15 then
    raise exception 'family cap should reserve true and then exceed, first %, flag %, second %', v_first, v_flag, v_second;
  end if;

  v_open := public.reserve_metered_usage(
    'c4c4c4c4-c4c4-4c4c-8c4c-c4c4c4c4c404'::uuid,
    'meal_generation',
    'free',
    now() - interval '1 day',
    null,
    now() - interval '40 days',
    40,
    null,
    600,
    15,
    false,
    null
  );
  if v_open->>'outcome' <> 'reserved' then
    raise exception 'a non-family generation should not consume the family cap, got %', v_open;
  end if;
end $$;

do $$
declare
  v_result jsonb;
  v_count int;
begin
  insert into public.receipt_scans (user_id, plan_tier, status)
  select 'c4c4c4c4-c4c4-4c4c-8c4c-c4c4c4c4c402', 'free', 'failed'
  from generate_series(1, 3);

  v_result := public.reserve_metered_usage(
    'c4c4c4c4-c4c4-4c4c-8c4c-c4c4c4c4c402'::uuid,
    'receipt_scan',
    'free',
    null,
    now() - interval '7 days',
    now() - interval '40 days',
    null,
    3,
    10,
    null,
    false,
    null
  );
  select count(*) into v_count
  from public.receipt_scans
  where user_id = 'c4c4c4c4-c4c4-4c4c-8c4c-c4c4c4c4c402';
  if v_result->>'outcome' <> 'quota_exceeded'
     or v_result->>'error' <> 'weekly_quota_exceeded'
     or (v_result->>'weekly')::int <> 3
     or (v_result->>'limit')::int <> 3
     or v_count <> 3 then
    raise exception 'three failed scans should make the fourth a weekly 429, got %, count %', v_result, v_count;
  end if;
end $$;

do $$
declare
  v_host uuid := 'c4c4c4c4-c4c4-4c4c-8c4c-c4c4c4c4c411';
  v_guest uuid := 'c4c4c4c4-c4c4-4c4c-8c4c-c4c4c4c4c412';
  v_premium uuid := 'c4c4c4c4-c4c4-4c4c-8c4c-c4c4c4c4c413';
  v_free_host uuid := 'c4c4c4c4-c4c4-4c4c-8c4c-c4c4c4c4c414';
  v_window timestamptz := now() - interval '40 days';
  v_expires timestamptz := now() + interval '2 hours';
  v_a uuid;
  v_b uuid;
  v_c uuid;
  v_code_a text;
  v_code_b text;
  v_code_c text;
  v_join_count int;
  v_create_count int;
  v_premium_count int;
begin
  v_a := public.create_dinner_share_atomic(v_host, v_expires, v_window, null);
  v_b := public.create_dinner_share_atomic(v_host, v_expires, v_window, null);
  v_c := public.create_dinner_share_atomic(v_host, v_expires, v_window, null);
  select invite_code into v_code_a from public.dinner_shares where id = v_a;
  select invite_code into v_code_b from public.dinner_shares where id = v_b;
  select invite_code into v_code_c from public.dinner_shares where id = v_c;

  perform public.join_dinner_share_atomic(v_guest, v_code_a, v_window, 2);
  delete from public.dinner_share_members
  where share_id = v_a and user_id = v_guest;
  perform public.join_dinner_share_atomic(v_guest, v_code_a, v_window, 2);
  select count(*) into v_join_count
  from public.dinner_share_quota_ledger
  where user_id = v_guest and action = 'join';
  if v_join_count <> 1 then
    raise exception 'join, leave, join of the same share should keep 1 ledger row, got %', v_join_count;
  end if;

  perform public.join_dinner_share_atomic(v_guest, v_code_b, v_window, 2);
  select count(*) into v_join_count
  from public.dinner_share_quota_ledger
  where user_id = v_guest and action = 'join';
  if v_join_count <> 2 then
    raise exception 'joining a second share should add a ledger row, got %', v_join_count;
  end if;

  begin
    perform public.join_dinner_share_atomic(v_guest, v_code_c, v_window, 2);
    raise exception 'third join should have been rejected';
  exception
    when others then
      if sqlerrm <> 'dinner_share_quota_exceeded' then
        raise;
      end if;
  end;
  select count(*) into v_join_count
  from public.dinner_share_quota_ledger
  where user_id = v_guest and action = 'join';
  if v_join_count <> 2 then
    raise exception 'rejected join must not add a ledger row, got %', v_join_count;
  end if;

  delete from public.dinner_shares where id = v_b;
  select count(*) into v_join_count
  from public.dinner_share_quota_ledger
  where user_id = v_guest and share_id = v_b;
  if v_join_count <> 1 then
    raise exception 'deleting a share must not delete its ledger row';
  end if;

  perform public.join_dinner_share_atomic(v_premium, v_code_a, v_window, null);
  perform public.join_dinner_share_atomic(v_premium, v_code_c, v_window, null);
  v_b := public.create_dinner_share_atomic(v_host, v_expires, v_window, null);
  select invite_code into v_code_b from public.dinner_shares where id = v_b;
  perform public.join_dinner_share_atomic(v_premium, v_code_b, v_window, null);
  select count(*) into v_premium_count
  from public.dinner_share_quota_ledger
  where user_id = v_premium and action = 'join';
  if v_premium_count <> 3 then
    raise exception 'premium joins should not be capped, got %', v_premium_count;
  end if;

  perform public.create_dinner_share_atomic(v_free_host, v_expires, v_window, 2);
  perform public.create_dinner_share_atomic(v_free_host, v_expires, v_window, 2);
  begin
    perform public.create_dinner_share_atomic(v_free_host, v_expires, v_window, 2);
    raise exception 'third create should have been rejected';
  exception
    when others then
      if sqlerrm <> 'dinner_share_quota_exceeded' then
        raise;
      end if;
  end;
  select count(*) into v_create_count
  from public.dinner_share_quota_ledger
  where user_id = v_free_host and action = 'create';
  if v_create_count <> 2 then
    raise exception 'rejected create must not leave a share or ledger row, got %', v_create_count;
  end if;
end $$;

rollback;
