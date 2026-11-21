-- Recipe pool phase 7. New AI generations become draft or private pool rows.
-- A passed QA row plus the creator's own cook signal promotes a draft to probation.

create table public.recipe_pool_qa (
  recipe_id uuid primary key references public.recipe_pool (id) on delete cascade,
  passed boolean not null,
  reasons text[] not null default '{}' check (reasons <@ array[
    'mapping_blocker', 'core_count', 'culinary_violation', 'allergen_text_mismatch',
    'pii', 'near_duplicate', 'moderation_flagged', 'moderation_unavailable'
  ]::text[]),
  checked_at timestamptz not null default now(),
  check (passed = (cardinality(reasons) = 0))
);

alter table public.recipe_pool_qa enable row level security;
revoke all on table public.recipe_pool_qa from public, anon, authenticated;
grant select on table public.recipe_pool_qa to service_role;

-- The global daily cap counts AI rows created today.
create index recipe_pool_ai_created_idx
  on public.recipe_pool (created_at)
  where source = 'ai_generated';

create function public.create_ai_pool_draft(
  p_id uuid,
  p_creator uuid,
  p_global_cap int,
  p_recipe jsonb,
  p_lines jsonb,
  p_privacy_reasons text[],
  p_extra_allergens text[],
  p_qa_reasons text[]
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- UTC day, like the interaction caps.
  v_day_start timestamptz := date_trunc('day', pg_catalog.now() at time zone 'utc') at time zone 'utc';
  v_privacy text[] := coalesce(p_privacy_reasons, '{}'::text[]);
  v_extra text[] := coalesce(p_extra_allergens, '{}'::text[]);
  v_qa text[] := coalesce(p_qa_reasons, '{}'::text[]);
begin
  if p_id is null or p_creator is null or p_global_cap is null or p_global_cap < 1 then
    raise exception 'ai pool draft needs an id, a creator and a positive cap';
  end if;
  if jsonb_typeof(p_recipe) is distinct from 'object'
     or jsonb_typeof(p_lines) is distinct from 'array'
     or jsonb_array_length(p_lines) not between 1 and 60 then
    raise exception 'ai pool draft needs a recipe object and 1 to 60 lines';
  end if;

  -- One lock for all AI drafts: both caps are counts, so parallel requests must queue.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('ai_pool_draft'));

  if (
    select count(*)
    from public.recipe_pool r
    where r.source = 'ai_generated'
      and r.creator_id = p_creator
      and r.created_at >= v_day_start
  ) >= 50 then
    return null;
  end if;

  if (
    select count(*)
    from public.recipe_pool r
    where r.source = 'ai_generated'
      and r.created_at >= v_day_start
  ) >= p_global_cap then
    return null;
  end if;

  begin
    insert into public.recipe_pool (
      id,
      status,
      source,
      creator_id,
      is_private,
      privacy_reasons,
      title,
      description,
      steps,
      servings,
      total_minutes,
      meal_types,
      nutrition_per_100g,
      extra_allergen_groups,
      content_hash,
      generation_key,
      model,
      prompt_version
    ) values (
      p_id,
      'draft',
      'ai_generated',
      p_creator,
      cardinality(v_privacy) > 0,
      v_privacy,
      p_recipe ->> 'title',
      null,
      p_recipe -> 'steps',
      (p_recipe ->> 'servings')::smallint,
      (p_recipe ->> 'total_minutes')::smallint,
      '{}',
      nullif(p_recipe -> 'nutrition_per_100g', 'null'::jsonb),
      v_extra,
      p_recipe ->> 'content_hash',
      p_recipe ->> 'generation_key',
      p_recipe ->> 'model',
      p_recipe ->> 'prompt_version'
    );
  exception when unique_violation then
    -- Same content already in the pool (or the same id). Not an error for the caller.
    return null;
  end;

  insert into public.recipe_ingredients (
    recipe_id,
    position,
    raw_text,
    display_name,
    ingredient_slug,
    role,
    amount,
    unit,
    is_to_taste,
    is_optional,
    preparation,
    us_display_hint,
    mapping_method,
    mapping_confidence
  )
  select
    p_id,
    line.position,
    line.raw_text,
    line.display_name,
    line.ingredient_slug,
    line.role,
    line.amount,
    line.unit,
    line.is_to_taste,
    line.is_optional,
    line.preparation,
    line.us_display_hint,
    line.mapping_method,
    line.mapping_confidence
  from jsonb_to_recordset(p_lines) as line (
    position smallint,
    raw_text text,
    display_name text,
    ingredient_slug text,
    role public.ingredient_role,
    amount numeric,
    unit public.metric_unit,
    is_to_taste boolean,
    is_optional boolean,
    preparation text,
    us_display_hint text,
    mapping_method public.mapping_method,
    mapping_confidence numeric
  );

  insert into public.recipe_pool_qa (recipe_id, passed, reasons)
  values (p_id, cardinality(v_qa) = 0, v_qa);

  if cardinality(v_privacy) > 0 then
    perform public.publish_recipe_pool_version(p_id, 'private', v_extra, '{}'::text[]);
  end if;

  return p_id;
end;
$$;

create function public.promote_ai_drafts()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row record;
  v_count int := 0;
begin
  for v_row in
    select r.id, r.extra_allergen_groups
    from public.recipe_pool r
    join public.recipe_pool_qa qa on qa.recipe_id = r.id and qa.passed
    where r.source = 'ai_generated'
      and r.status = 'draft'
      and not r.is_private
      and r.status_reason is null
      and exists (
        select 1
        from public.user_recipe_interactions i
        where i.recipe_id = r.id
          and i.user_id = r.creator_id
          and i.event in ('favorited', 'started_cooking', 'cooked')
      )
    order by r.created_at, r.id
    limit 200
  loop
    begin
      perform public.publish_recipe_pool_version(
        v_row.id, 'probation', v_row.extra_allergen_groups, '{}'::text[]
      );
      v_count := v_count + 1;
    exception when others then
      -- Publish failures are deterministic (mapping floor, core count, content clash).
      -- Mark the draft so the hourly batch does not retry it forever.
      raise warning 'promote_ai_drafts % failed: %', v_row.id, sqlstate;
      update public.recipe_pool
      set status_reason = 'promote_failed'
      where id = v_row.id
        and status = 'draft';
    end;
  end loop;

  return v_count;
end;
$$;

revoke execute on function public.create_ai_pool_draft(
  uuid, uuid, int, jsonb, jsonb, text[], text[], text[]
) from public, anon, authenticated;
grant execute on function public.create_ai_pool_draft(
  uuid, uuid, int, jsonb, jsonb, text[], text[], text[]
) to service_role;

revoke execute on function public.promote_ai_drafts() from public, anon, authenticated;
grant execute on function public.promote_ai_drafts() to service_role;

notify pgrst, 'reload schema';
