-- One connection. Eight join attempts in 15 minutes are stored.
-- The ninth call refuses and does not write dinner_share_quota_ledger.
-- An attempt older than 15 minutes does not count.
\set ON_ERROR_STOP on
begin;

insert into auth.users (id, aud, role, email)
values
  ('d3d3d3d3-d3d3-4d3d-8d3d-d3d3d3d3d301', 'authenticated', 'authenticated', 'join-attempts@example.com'),
  ('d3d3d3d3-d3d3-4d3d-8d3d-d3d3d3d3d302', 'authenticated', 'authenticated', 'join-attempts-old@example.com'),
  ('d3d3d3d3-d3d3-4d3d-8d3d-d3d3d3d3d303', 'authenticated', 'authenticated', 'join-attempts-other@example.com');

do $$
declare
  v_user uuid := 'd3d3d3d3-d3d3-4d3d-8d3d-d3d3d3d3d301';
  v_other uuid := 'd3d3d3d3-d3d3-4d3d-8d3d-d3d3d3d3d303';
  v_allowed boolean;
  v_count int;
  v_ledger int;
begin
  for i in 1..8 loop
    v_allowed := public.record_dinner_share_join_attempt(v_user);
    if v_allowed is not true then
      raise exception 'attempt % should be recorded, got %', i, v_allowed;
    end if;
  end loop;

  select count(*) into v_count
  from public.dinner_share_join_attempts
  where user_id = v_user
    and created_at >= now() - interval '15 minutes';
  if v_count <> 8 then
    raise exception 'expected 8 attempts in the window, got %', v_count;
  end if;

  v_allowed := public.record_dinner_share_join_attempt(v_user);
  if v_allowed is not false then
    raise exception 'ninth attempt should be refused, got %', v_allowed;
  end if;

  select count(*) into v_count
  from public.dinner_share_join_attempts
  where user_id = v_user;
  if v_count <> 8 then
    raise exception 'a refused attempt must not insert a row, got %', v_count;
  end if;

  select count(*) into v_ledger
  from public.dinner_share_quota_ledger
  where user_id = v_user;
  if v_ledger <> 0 then
    raise exception 'join attempts must not write the monthly ledger, got %', v_ledger;
  end if;

  v_allowed := public.record_dinner_share_join_attempt(v_other);
  if v_allowed is not true then
    raise exception 'another user is not blocked by the first user''s attempts, got %', v_allowed;
  end if;
end $$;

do $$
declare
  v_user uuid := 'd3d3d3d3-d3d3-4d3d-8d3d-d3d3d3d3d302';
  v_allowed boolean;
  v_recent int;
  v_total int;
begin
  insert into public.dinner_share_join_attempts (user_id, created_at)
  select v_user, now() - interval '16 minutes'
  from generate_series(1, 8);

  v_allowed := public.record_dinner_share_join_attempt(v_user);
  if v_allowed is not true then
    raise exception 'attempts older than 15 minutes should not count, got %', v_allowed;
  end if;

  select count(*) into v_recent
  from public.dinner_share_join_attempts
  where user_id = v_user
    and created_at >= now() - interval '15 minutes';
  select count(*) into v_total
  from public.dinner_share_join_attempts
  where user_id = v_user;
  if v_recent <> 1 or v_total <> 9 then
    raise exception 'expected 1 recent attempt and 8 stale rows, got recent % total %', v_recent, v_total;
  end if;
end $$;

do $$
begin
  begin
    execute 'set local role authenticated';
    perform public.record_dinner_share_join_attempt('d3d3d3d3-d3d3-4d3d-8d3d-d3d3d3d3d301');
    raise exception 'authenticated was able to record a join attempt';
  exception
    when insufficient_privilege then
      null;
  end;

  begin
    execute 'set local role authenticated';
    perform count(*) from public.dinner_share_join_attempts;
    raise exception 'authenticated was able to read join attempts';
  exception
    when insufficient_privilege then
      null;
  end;

  execute 'reset role';
end $$;

rollback;
