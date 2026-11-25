-- Pool serves count toward the meal_generation quota (product decision 2026-11-25,
-- "for now"). record_pool_serve now reserves through reserve_metered_usage in the
-- same transaction, so pool and AI share one counter, lock and set of limits.
-- The unmetered signature is dropped so no caller can serve without a quota.
-- Release: push this migration together with the ai-meal-proxy redeploy; the old
-- function build calls the dropped signature and its pool serves fail closed.

drop function public.record_pool_serve(uuid, text, uuid, uuid, boolean, uuid);

create function public.record_pool_serve(
  p_user_id uuid,
  p_idempotency_key text,
  p_session_id uuid,
  p_recipe_id uuid,
  p_was_exploration boolean,
  p_recipes_row_id uuid,
  p_plan_tier text,
  p_day_start timestamptz,
  p_month_start timestamptz,
  p_daily_limit integer,
  p_monthly_limit integer,
  p_family_monthly_limit integer,
  p_uses_family_context boolean
)
returns table (
  recipe_id uuid,
  session_id uuid,
  recipes_row_id uuid,
  was_exploration boolean,
  slate_position smallint,
  replayed boolean
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_key text := btrim(coalesce(p_idempotency_key, ''));
  v_existing public.recommendation_serves;
  v_session public.recommendation_sessions;
  v_recipe public.recipe_pool;
  v_hour_count bigint;
  v_position smallint;
  v_quota jsonb;
  v_generation_id uuid;
begin
  if p_user_id is null or p_session_id is null or p_recipe_id is null or p_recipes_row_id is null then
    raise exception 'pool_serve_session';
  end if;
  if v_key = '' or char_length(v_key) > 200 then
    raise exception 'pool_serve_session';
  end if;
  -- Every tier has both limits; a missing one would serve without a quota.
  if p_daily_limit is null or p_monthly_limit is null or p_day_start is null or p_month_start is null then
    raise exception 'pool_serve_session';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('pool_serve'),
    pg_catalog.hashtext(p_user_id::text)
  );

  select existing.*
    into v_existing
  from public.recommendation_serves existing
  where existing.user_id = p_user_id
    and existing.idempotency_key = v_key;
  if found then
    return query
    select
      v_existing.recipe_id,
      v_existing.session_id,
      v_existing.recipes_row_id,
      v_existing.was_exploration,
      v_existing.slate_position,
      true;
    return;
  end if;

  select count(*)
    into v_hour_count
  from public.user_recipe_interactions existing
  where existing.user_id = p_user_id
    and existing.event = 'impression'
    and existing.created_at >= pg_catalog.now() - interval '1 hour';
  if v_hour_count >= 60 then
    raise exception 'pool_hourly_limit';
  end if;

  select session_row.*
    into v_session
  from public.recommendation_sessions session_row
  where session_row.id = p_session_id
    and session_row.user_id = p_user_id
  for update;
  if not found or v_session.expires_at <= pg_catalog.now() then
    raise exception 'pool_serve_session';
  end if;

  select recipe.*
    into v_recipe
  from public.recipe_pool recipe
  where recipe.id = p_recipe_id;
  if not found
     or v_recipe.is_private
     or v_recipe.status not in ('probation', 'verified') then
    raise exception 'pool_serve_recipe';
  end if;
  if not exists (
    select 1
    from public.recipes cached
    where cached.id = p_recipes_row_id
      and cached.cache_key = 'pool:' || p_recipe_id::text
  ) then
    raise exception 'pool_serve_recipe';
  end if;

  if p_recipe_id = any (v_session.served_recipe_ids) then
    raise exception 'pool_serve_duplicate';
  end if;
  if cardinality(v_session.served_recipe_ids) >= 200 then
    raise exception 'pool_serve_full';
  end if;
  if p_was_exploration then
    if v_recipe.status <> 'probation' or not v_session.exploration_eligible then
      raise exception 'pool_serve_exploration';
    end if;
    if v_session.served_count > 0
       and (v_session.exploration_count::numeric / v_session.served_count) >= 0.15 then
      raise exception 'pool_serve_exploration';
    end if;
  end if;

  -- Same counter, lock, limits and errors as an AI generation. It runs after the
  -- replay return and every refusal above, so a replay or a refused serve
  -- consumes nothing, and a later error rolls the reservation back with the serve.
  v_quota := public.reserve_metered_usage(
    p_user_id,
    'meal_generation',
    p_plan_tier,
    p_day_start,
    null,
    p_month_start,
    p_daily_limit,
    null,
    p_monthly_limit,
    p_family_monthly_limit,
    coalesce(p_uses_family_context, false),
    null
  );
  if v_quota ->> 'outcome' = 'quota_exceeded' then
    raise exception 'pool_quota_exceeded' using detail = v_quota::text;
  end if;
  if v_quota ->> 'outcome' <> 'reserved' then
    raise exception 'pool_serve_session';
  end if;
  v_generation_id := (v_quota ->> 'id')::uuid;

  update public.meal_generations generation
  set status = 'succeeded',
      recipe_id = p_recipes_row_id
  where generation.id = v_generation_id;

  v_position := case
    when v_session.served_count <= 99 then v_session.served_count::smallint
    else null::smallint
  end;

  insert into public.recommendation_serves (
    user_id,
    idempotency_key,
    session_id,
    recipe_id,
    slate_position,
    was_exploration,
    recipes_row_id
  ) values (
    p_user_id,
    v_key,
    p_session_id,
    p_recipe_id,
    v_position,
    p_was_exploration,
    p_recipes_row_id
  );

  update public.recommendation_sessions session_row
  set
    served_recipe_ids = session_row.served_recipe_ids || array[p_recipe_id],
    served_count = session_row.served_count + 1,
    exploration_count = session_row.exploration_count + case when p_was_exploration then 1 else 0 end,
    last_served_at = pg_catalog.now()
  where session_row.id = p_session_id
    and session_row.user_id = p_user_id;

  -- record_recipe_interaction rejects impression events, so the serve writes one itself.
  insert into public.user_recipe_interactions (
    user_id,
    recipe_id,
    session_id,
    event,
    slate_position,
    was_exploration,
    client_event_id
  ) values (
    p_user_id,
    p_recipe_id,
    p_session_id,
    'impression'::public.interaction_event,
    v_position,
    p_was_exploration,
    pg_catalog.gen_random_uuid()
  );

  return query
  select p_recipe_id, p_session_id, p_recipes_row_id, p_was_exploration, v_position, false;
end;
$$;

revoke all on function public.record_pool_serve(uuid, text, uuid, uuid, boolean, uuid, text, timestamptz, timestamptz, integer, integer, integer, boolean)
  from public, anon, authenticated;

grant execute on function public.record_pool_serve(uuid, text, uuid, uuid, boolean, uuid, text, timestamptz, timestamptz, integer, integer, integer, boolean)
  to service_role;

notify pgrst, 'reload schema';
