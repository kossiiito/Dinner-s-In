-- Idempotent pool serve. The advisory lock covers replay and the hourly cap together.

create table public.recommendation_serves (
  user_id uuid not null references public.profiles (id) on delete cascade,
  idempotency_key text not null check (
    char_length(idempotency_key) between 1 and 200
    and idempotency_key = btrim(idempotency_key)
  ),
  session_id uuid not null references public.recommendation_sessions (id) on delete cascade,
  recipe_id uuid not null references public.recipe_pool (id),
  slate_position smallint check (slate_position is null or slate_position between 0 and 99),
  was_exploration boolean not null,
  recipes_row_id uuid not null references public.recipes (id),
  created_at timestamptz not null default now(),
  primary key (user_id, idempotency_key)
);

alter table public.recommendation_serves enable row level security;

revoke all on table public.recommendation_serves from anon, authenticated;

create function public.record_pool_serve(
  p_user_id uuid,
  p_idempotency_key text,
  p_session_id uuid,
  p_recipe_id uuid,
  p_was_exploration boolean,
  p_recipes_row_id uuid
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
begin
  if p_user_id is null or p_session_id is null or p_recipe_id is null or p_recipes_row_id is null then
    raise exception 'pool_serve_session';
  end if;
  if v_key = '' or char_length(v_key) > 200 then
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

revoke all on function public.record_pool_serve(uuid, text, uuid, uuid, boolean, uuid)
  from public, anon, authenticated;

grant execute on function public.record_pool_serve(uuid, text, uuid, uuid, boolean, uuid)
  to service_role;

notify pgrst, 'reload schema';
