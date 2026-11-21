-- Service-role Beta prior for a seed recipe that already has stats and no interactions.
-- numeric(8,3) is why alpha and beta are rounded to 3 decimal places.
-- shortcut: the interaction check is not serialized with inserts, upgrade if ingest can overlap live serving

create function public.set_seed_prior(
  p_id uuid,
  p_rating numeric,
  p_rating_count int
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_source public.recipe_source;
  v_mean numeric;
  v_strength numeric;
  v_alpha numeric;
  v_beta numeric;
begin
  if p_id is null or p_rating is null or p_rating_count is null then
    raise exception 'set_seed_prior requires an id, a rating, and a count';
  end if;
  if p_rating < 1 or p_rating > 5 then
    raise exception 'set_seed_prior rating must be between 1 and 5';
  end if;
  if p_rating_count <= 0 then
    raise exception 'set_seed_prior rating count must be positive';
  end if;

  select r.source
    into v_source
  from public.recipe_pool r
  where r.id = p_id;
  if not found then
    raise exception 'recipe_pool % not found', p_id;
  end if;
  if v_source <> 'seed' then
    raise exception 'recipe_pool % is not a seed recipe', p_id;
  end if;

  perform 1
  from public.recipe_pool_stats stats
  where stats.recipe_id = p_id
  for update;
  if not found then
    raise exception 'recipe_pool % has no stats row', p_id;
  end if;

  if exists (
    select 1
    from public.user_recipe_interactions existing
    where existing.recipe_id = p_id
  ) then
    raise exception 'recipe_pool % already has interactions', p_id;
  end if;

  v_mean := pg_catalog.greatest(0.05, pg_catalog.least(0.95, (p_rating - 1) / 4));
  v_strength := pg_catalog.greatest(2, pg_catalog.least(20, p_rating_count::numeric / 5));
  v_alpha := pg_catalog.round(v_mean * v_strength, 3);
  v_beta := pg_catalog.round((1 - v_mean) * v_strength, 3);

  update public.recipe_pool_stats
  set
    prior_alpha = v_alpha,
    prior_beta = v_beta,
    alpha = v_alpha,
    beta = v_beta
  where recipe_id = p_id;
  if not found then
    raise exception 'recipe_pool % stats were not updated', p_id;
  end if;
end;
$$;

revoke execute on function public.set_seed_prior(uuid, numeric, int)
  from public, anon, authenticated;
grant execute on function public.set_seed_prior(uuid, numeric, int)
  to service_role;

notify pgrst, 'reload schema';
