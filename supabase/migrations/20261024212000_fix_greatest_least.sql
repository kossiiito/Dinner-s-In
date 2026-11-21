-- GREATEST and LEAST are SQL syntax, not functions, so pg_catalog.greatest and
-- pg_catalog.least do not exist. Both functions below failed on every call.
-- Same signatures and bodies as the original migrations, only those calls change.

create or replace function public.match_pool_candidates(
  p_pantry_families text[],
  p_mode public.pool_pantry_mode,
  p_blocked_allergens text[],
  p_required_diets text[],
  p_excluded_ids uuid[],
  p_include_probation boolean,
  p_max_minutes integer,
  p_limit integer default 150
)
returns table (
  id uuid,
  status public.recipe_pool_status,
  core_family_slugs text[],
  all_ingredient_slugs text[],
  total_minutes smallint,
  alpha numeric,
  beta numeric
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_pantry text[] := '{}'::text[];
  v_blocked text[] := '{}'::text[];
  v_diets text[] := '{}'::text[];
  v_excluded uuid[] := '{}'::uuid[];
  v_include_probation boolean := coalesce(p_include_probation, false);
  v_limit integer := 150;
begin
  if p_mode is null then
    raise exception 'pantry mode is required';
  end if;

  select coalesce(array_agg(distinct item), '{}'::text[])
    into v_pantry
  from pg_catalog.unnest(coalesce(p_pantry_families, '{}'::text[])) as item
  where item is not null and item <> '';

  select coalesce(array_agg(distinct item), '{}'::text[])
    into v_blocked
  from pg_catalog.unnest(coalesce(p_blocked_allergens, '{}'::text[])) as item
  where item is not null and item <> '';

  select coalesce(array_agg(distinct item), '{}'::text[])
    into v_diets
  from pg_catalog.unnest(coalesce(p_required_diets, '{}'::text[])) as item
  where item is not null and item <> '';

  select coalesce(array_agg(distinct item), '{}'::uuid[])
    into v_excluded
  from pg_catalog.unnest(coalesce(p_excluded_ids, '{}'::uuid[])) as item
  where item is not null;

  if not public.valid_allergen_groups(v_blocked) then
    raise exception 'invalid allergen groups';
  end if;
  if not public.valid_diet_tags(v_diets) then
    raise exception 'invalid diet tags';
  end if;

  v_limit := least(greatest(coalesce(p_limit, 150), 1), 300);

  return query
  select
    r.id,
    r.status,
    r.core_family_slugs,
    r.all_ingredient_slugs,
    r.total_minutes,
    s.alpha,
    s.beta
  from public.recipe_pool r
  join public.recipe_pool_stats s on s.recipe_id = r.id
  where r.status in ('probation', 'verified')
    and (v_include_probation or r.status = 'verified')
    and not r.is_private
    and not (r.allergen_groups && v_blocked)
    and r.diet_tags @> v_diets
    and not (r.id = any (v_excluded))
    and (
      p_max_minutes is null
      or r.total_minutes <= (p_max_minutes::numeric * 1.2)
    )
    and (
      (p_mode = 'shopping_trip')
      or (p_mode = 'pantry_only' and r.core_family_slugs <@ v_pantry)
      or (
        p_mode = 'mainly_pantry'
        and r.core_family_slugs && v_pantry
        and (
          select count(*)
          from (
            select distinct family
            from pg_catalog.unnest(r.core_family_slugs) as family
          ) as outside_family
          where outside_family.family <> all (v_pantry)
        ) <= 1
      )
    )
  order by (
    select count(*)
    from (
      select distinct family
      from pg_catalog.unnest(r.core_family_slugs) as family
    ) as matched_family
    where matched_family.family = any (v_pantry)
  ) desc,
  s.posterior_mean desc,
  r.id asc
  limit v_limit;
end;
$$;

create or replace function public.set_seed_prior(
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

  v_mean := greatest(0.05, least(0.95, (p_rating - 1) / 4));
  v_strength := greatest(2, least(20, p_rating_count::numeric / 5));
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

notify pgrst, 'reload schema';
