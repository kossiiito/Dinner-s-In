-- Service-role candidate filter for the recipe pool. Read only.
-- The status predicate matches the partial GIN indexes on family, allergen, and diet arrays.

create function public.match_pool_candidates(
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

  v_limit := pg_catalog.least(pg_catalog.greatest(coalesce(p_limit, 150), 1), 300);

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

revoke all on function public.match_pool_candidates(
  text[], public.pool_pantry_mode, text[], text[], uuid[], boolean, integer, integer
) from public, anon, authenticated;

grant execute on function public.match_pool_candidates(
  text[], public.pool_pantry_mode, text[], text[], uuid[], boolean, integer, integer
) to service_role;

notify pgrst, 'reload schema';
