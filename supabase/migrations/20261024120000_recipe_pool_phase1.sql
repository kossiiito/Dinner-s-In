-- Recipe pool phase 1. Forward only: recipes and favorites stay as they are.

create extension if not exists pg_trgm with schema extensions;

create type public.recipe_pool_status as enum
  ('draft', 'private', 'probation', 'verified', 'suppressed', 'archived', 'blocked');
create type public.recipe_source as enum ('seed', 'ai_generated');
create type public.ingredient_role as enum ('core', 'secondary', 'aromatic', 'staple', 'spice');
create type public.metric_unit as enum ('g', 'ml', 'piece');
create type public.mapping_method as enum ('exact', 'alias', 'hierarchy', 'fuzzy', 'manual', 'unmapped');
create type public.interaction_event as enum
  ('impression', 'opened', 'started_cooking', 'cooked', 'favorited', 'skipped', 'disliked', 'reported');
create type public.pool_pantry_mode as enum ('pantry_only', 'mainly_pantry', 'shopping_trip');

create function public.valid_allergen_groups(v text[])
returns boolean
language sql
immutable
parallel safe
set search_path = ''
as $$
  select v <@ array[
    'peanuts', 'tree_nuts', 'gluten', 'dairy', 'eggs', 'fish', 'shellfish', 'soy',
    'sesame', 'celery', 'mustard', 'sulfites', 'lupin', 'molluscs'
  ]::text[]
$$;

create function public.valid_diet_tags(v text[])
returns boolean
language sql
immutable
parallel safe
set search_path = ''
as $$
  select v <@ array[
    'vegetarian', 'vegan', 'pescatarian', 'keto', 'high_protein', 'gluten_free'
  ]::text[]
$$;

create table public.ingredients (
  slug text primary key check (slug ~ '^[a-z][a-z0-9_]{1,62}$'),
  display_name text not null check (length(display_name) between 1 and 80),
  parent_slug text references public.ingredients (slug),
  family_slug text not null references public.ingredients (slug),
  depth smallint not null default 0 check (depth between 0 and 4),
  category text not null,
  default_role public.ingredient_role not null,
  allergen_groups text[] not null default '{}' check (public.valid_allergen_groups(allergen_groups)),
  diet_conflicts text[] not null default '{}' check (public.valid_diet_tags(diet_conflicts)),
  density_g_per_ml numeric(6, 3) check (density_g_per_ml > 0),
  grams_per_piece numeric(8, 2) check (grams_per_piece > 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (parent_slug is distinct from slug)
);

create table public.ingredient_aliases (
  id bigint generated always as identity primary key,
  alias text not null check (length(alias) between 1 and 120),
  ingredient_slug text not null references public.ingredients (slug) on delete cascade,
  locale text not null default 'en-US',
  confidence numeric(3, 2) not null default 1.00 check (confidence > 0 and confidence <= 1),
  source text not null default 'curated' check (source in ('curated', 'seed_import', 'reviewed_auto')),
  created_at timestamptz not null default now(),
  unique (locale, alias)
);

-- Roots are substitution families (chicken), not broad taxonomy (poultry).
-- parent_slug of a node that already has children is frozen so a leaf move cannot close a cycle.
create function public.ingredients_set_hierarchy()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_family text;
  v_depth smallint;
begin
  if tg_op = 'UPDATE' then
    if new.slug is distinct from old.slug then
      raise exception 'ingredients.slug is immutable';
    end if;
    if new.parent_slug is distinct from old.parent_slug and exists (
      select 1
      from public.ingredients child
      where child.parent_slug = old.slug
    ) then
      raise exception 'ingredients % has children; parent_slug is frozen', old.slug;
    end if;
  end if;

  if new.parent_slug is null then
    new.family_slug := new.slug;
    new.depth := 0;
  else
    select parent.family_slug, parent.depth
      into v_family, v_depth
    from public.ingredients parent
    where parent.slug = new.parent_slug;
    if not found then
      raise exception 'ingredients parent % not found', new.parent_slug;
    end if;
    new.family_slug := v_family;
    new.depth := (v_depth + 1)::smallint;
  end if;

  return new;
end;
$$;

create trigger ingredients_set_hierarchy
before insert or update on public.ingredients
for each row execute function public.ingredients_set_hierarchy();

create table public.recipe_pool (
  id uuid primary key default gen_random_uuid(),
  lineage_id uuid not null,
  version int not null default 1 check (version >= 1),
  parent_version_id uuid references public.recipe_pool (id),
  status public.recipe_pool_status not null default 'draft',
  source public.recipe_source not null,
  creator_id uuid references public.profiles (id) on delete set null,
  is_private boolean not null,
  privacy_reasons text[] not null default '{}' check (privacy_reasons <@ array[
    'custom_text', 'child_profile', 'family_share', 'low_confidence_mapping'
  ]::text[]),
  locale text not null default 'en-US',
  title text not null check (length(title) between 3 and 120),
  description text check (length(description) <= 500),
  steps jsonb not null check (
    jsonb_typeof(steps) = 'array' and jsonb_array_length(steps) between 1 and 30
  ),
  servings smallint not null check (servings between 1 and 12),
  total_minutes smallint check (total_minutes between 1 and 720),
  cuisine text,
  meal_types text[] not null default '{}' check (meal_types <@ array[
    'breakfast', 'lunch', 'dinner', 'snack', 'dessert'
  ]::text[]),
  nutrition_per_100g jsonb,
  core_slugs text[] not null default '{}',
  core_family_slugs text[] not null default '{}',
  all_ingredient_slugs text[] not null default '{}',
  spice_slugs text[] not null default '{}',
  extra_allergen_groups text[] not null default '{}' check (public.valid_allergen_groups(extra_allergen_groups)),
  allergen_groups text[] not null default '{}' check (public.valid_allergen_groups(allergen_groups)),
  diet_tags text[] not null default '{}' check (public.valid_diet_tags(diet_tags)),
  core_count smallint generated always as (cardinality(core_slugs)::smallint) stored,
  content_hash text not null check (content_hash ~ '^[0-9a-f]{64}$'),
  generation_key text,
  model text,
  prompt_version text,
  external_source_ref text,
  image_path text check (image_path ~ '^pool/[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$'),
  status_reason text check (length(status_reason) <= 200),
  status_changed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (lineage_id, version),
  check (is_private = (cardinality(privacy_reasons) > 0)),
  check (not is_private or status in ('draft', 'private', 'archived', 'blocked')),
  check (status <> 'private' or is_private),
  check (status not in ('probation', 'verified') or core_count between 1 and 6)
);

create unique index recipe_pool_one_servable_per_lineage
  on public.recipe_pool (lineage_id)
  where status in ('probation', 'verified');
create unique index recipe_pool_public_content_uq
  on public.recipe_pool (content_hash)
  where not is_private and status not in ('archived', 'blocked');
create unique index recipe_pool_private_content_uq
  on public.recipe_pool (creator_id, content_hash)
  where is_private;
create index recipe_pool_core_family_gin
  on public.recipe_pool using gin (core_family_slugs)
  where status in ('probation', 'verified');
create index recipe_pool_allergens_gin
  on public.recipe_pool using gin (allergen_groups)
  where status in ('probation', 'verified');
create index recipe_pool_diet_gin
  on public.recipe_pool using gin (diet_tags)
  where status in ('probation', 'verified');
create index recipe_pool_all_slugs_gin
  on public.recipe_pool using gin (all_ingredient_slugs);
create index recipe_pool_creator_idx
  on public.recipe_pool (creator_id, created_at desc)
  where creator_id is not null;
create index recipe_pool_generation_key_idx
  on public.recipe_pool (generation_key)
  where generation_key is not null;
create index ingredient_aliases_trgm
  on public.ingredient_aliases using gin (alias extensions.gin_trgm_ops);

create function public.recipe_pool_set_lineage()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.id is null then
    new.id := pg_catalog.gen_random_uuid();
  end if;
  new.lineage_id := coalesce(new.lineage_id, new.id);

  if new.version = 1 then
    if new.parent_version_id is not null then
      raise exception 'recipe_pool %: version 1 has no parent', new.id;
    end if;
  else
    if new.parent_version_id is null then
      raise exception 'recipe_pool %: version % requires a parent', new.id, new.version;
    end if;
    if not exists (
      select 1
      from public.recipe_pool parent
      where parent.id = new.parent_version_id
        and parent.lineage_id = new.lineage_id
    ) then
      raise exception 'recipe_pool %: parent % is not in lineage %',
        new.id, new.parent_version_id, new.lineage_id;
    end if;
  end if;

  return new;
end;
$$;

create trigger recipe_pool_set_lineage
before insert on public.recipe_pool
for each row execute function public.recipe_pool_set_lineage();

create function public.recipe_pool_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_allowed boolean;
begin
  if tg_op = 'DELETE' then
    if old.status not in ('draft', 'private') then
      raise exception 'recipe_pool %: % rows are archived, never deleted', old.id, old.status;
    end if;
    return old;
  end if;

  if new.id <> old.id
     or new.lineage_id <> old.lineage_id
     or new.version <> old.version
     or new.source <> old.source
     or new.is_private <> old.is_private then
    raise exception 'recipe_pool identity is immutable';
  end if;

  if new.creator_id is distinct from old.creator_id and new.creator_id is not null then
    raise exception 'creator_id may only be cleared';
  end if;

  -- core_count is stored generated and still null in a BEFORE trigger, so it is
  -- not an independent column. core_slugs remains outside the whitelist.
  if old.status <> 'draft'
     and (pg_catalog.to_jsonb(new) - array[
       'status', 'status_reason', 'status_changed_at', 'image_path',
       'allergen_groups', 'diet_tags', 'creator_id', 'core_count'
     ])
     is distinct from
     (pg_catalog.to_jsonb(old) - array[
       'status', 'status_reason', 'status_changed_at', 'image_path',
       'allergen_groups', 'diet_tags', 'creator_id', 'core_count'
     ]) then
    raise exception 'recipe_pool % is immutable; fork a new version', old.id;
  end if;

  if old.status <> 'draft'
     and (
       new.allergen_groups is distinct from old.allergen_groups
       or new.diet_tags is distinct from old.diet_tags
     )
     and pg_catalog.current_setting('mealbuddy.rederive', true) is distinct from 'on' then
    raise exception 'recipe_pool %: allergen_groups and diet_tags change only during rederive', old.id;
  end if;

  if new.image_path is distinct from old.image_path
     and old.image_path is not null
     and new.image_path is not null then
    raise exception 'recipe_pool %: image_path cannot be replaced', old.id;
  end if;

  if new.status is distinct from old.status then
    new.status_changed_at := pg_catalog.now();
    v_allowed := case old.status
      when 'draft' then new.status in ('private', 'probation', 'blocked')
        or (new.status = 'verified' and old.source = 'seed')
      when 'private' then new.status in ('archived', 'blocked')
      when 'probation' then new.status in ('verified', 'suppressed', 'archived', 'blocked')
      when 'verified' then new.status in ('suppressed', 'archived', 'blocked')
      when 'suppressed' then new.status in ('probation', 'verified', 'archived', 'blocked')
      else false
    end;
    if not v_allowed then
      raise exception 'recipe_pool %: invalid status transition % -> %',
        old.id, old.status, new.status;
    end if;
  end if;

  return new;
end;
$$;

create trigger recipe_pool_guard
before update or delete on public.recipe_pool
for each row execute function public.recipe_pool_guard();

-- Volume stays ml, mass stays g, counts stay piece. No cross-dimension conversion on write.
create table public.recipe_ingredients (
  recipe_id uuid not null references public.recipe_pool (id) on delete cascade,
  position smallint not null check (position between 0 and 59),
  raw_text text not null check (length(raw_text) between 1 and 200),
  display_name text not null check (length(display_name) between 1 and 80),
  ingredient_slug text references public.ingredients (slug),
  role public.ingredient_role not null,
  amount numeric(10, 3),
  unit public.metric_unit,
  is_to_taste boolean not null default false,
  is_optional boolean not null default false,
  preparation text check (length(preparation) <= 80),
  us_display_hint text check (us_display_hint in (
    'cup', 'tbsp', 'tsp', 'fl_oz', 'oz', 'lb', 'piece', 'pinch'
  )),
  mapping_method public.mapping_method not null,
  mapping_confidence numeric(3, 2) not null check (mapping_confidence between 0 and 1),
  primary key (recipe_id, position),
  check (
    (is_to_taste and amount is null and unit is null)
    or (not is_to_taste and amount > 0 and unit is not null)
  ),
  check ((mapping_method = 'unmapped') = (ingredient_slug is null))
);

create index recipe_ingredients_slug_idx
  on public.recipe_ingredients (ingredient_slug);

-- ON DELETE CASCADE removes the parent before this BEFORE DELETE runs.
-- A missing parent is that cascade. An insert of an unknown parent is not.
create function public.recipe_ingredients_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status public.recipe_pool_status;
begin
  if tg_op = 'DELETE' then
    select r.status into v_status
    from public.recipe_pool r
    where r.id = old.recipe_id;
    if not found then
      return old;
    end if;
    if v_status <> 'draft' then
      raise exception 'recipe_ingredients of % are frozen', old.recipe_id;
    end if;
    return old;
  end if;

  select r.status into v_status
  from public.recipe_pool r
  where r.id = new.recipe_id;
  if not found then
    raise exception 'recipe_pool % not found', new.recipe_id;
  end if;
  if v_status <> 'draft' then
    raise exception 'recipe_ingredients of % are frozen', new.recipe_id;
  end if;

  if tg_op = 'UPDATE' and new.recipe_id is distinct from old.recipe_id then
    select r.status into v_status
    from public.recipe_pool r
    where r.id = old.recipe_id;
    if not found or v_status <> 'draft' then
      raise exception 'recipe_ingredients of % are frozen', old.recipe_id;
    end if;
  end if;

  return new;
end;
$$;

create trigger recipe_ingredients_guard
before insert or update or delete on public.recipe_ingredients
for each row execute function public.recipe_ingredients_guard();

-- Updated often, and never through the recipe immutability trigger. No client access.
create table public.recipe_pool_stats (
  recipe_id uuid primary key references public.recipe_pool (id) on delete cascade,
  prior_alpha numeric(8, 3) not null check (prior_alpha > 0),
  prior_beta numeric(8, 3) not null check (prior_beta > 0),
  alpha numeric(10, 3) not null check (alpha > 0),
  beta numeric(10, 3) not null check (beta > 0),
  exposures int not null default 0,
  reporters int not null default 0,
  posterior_mean numeric generated always as (alpha / (alpha + beta)) stored,
  lower_bound numeric generated always as (
    alpha / (alpha + beta)
    - 1.2816 * sqrt(alpha * beta / ((alpha + beta) ^ 2 * (alpha + beta + 1)))
  ) stored,
  refreshed_at timestamptz not null default now()
);

create table public.recommendation_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  context_hash text not null check (context_hash ~ '^[0-9a-f]{64}$'),
  pantry_mode public.pool_pantry_mode not null,
  pantry_family_slugs text[] not null default '{}',
  required_diet_tags text[] not null default '{}' check (public.valid_diet_tags(required_diet_tags)),
  exploration_eligible boolean not null,
  served_recipe_ids uuid[] not null default '{}' check (cardinality(served_recipe_ids) <= 200),
  served_count int not null default 0,
  exploration_count int not null default 0 check (exploration_count <= served_count),
  algorithm_version text not null,
  created_at timestamptz not null default now(),
  last_served_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '6 hours'
);

create index recommendation_sessions_ctx_idx
  on public.recommendation_sessions (user_id, context_hash, expires_at desc);

create table public.user_recipe_interactions (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  recipe_id uuid not null references public.recipe_pool (id) on delete cascade,
  session_id uuid references public.recommendation_sessions (id) on delete set null,
  event public.interaction_event not null,
  slate_position smallint check (slate_position between 0 and 99),
  was_exploration boolean not null default false,
  client_event_id uuid not null,
  report_reason text check (report_reason in ('allergen', 'unsafe', 'wrong', 'offensive', 'other')),
  created_at timestamptz not null default now(),
  unique (user_id, client_event_id),
  check ((event = 'reported') = (report_reason is not null))
);

create index uri_recipe_user_idx
  on public.user_recipe_interactions (recipe_id, user_id, event);
create index uri_user_created_idx
  on public.user_recipe_interactions (user_id, created_at desc);
create index uri_created_brin
  on public.user_recipe_interactions using brin (created_at);

alter table public.ingredients enable row level security;
alter table public.ingredient_aliases enable row level security;
alter table public.recipe_pool enable row level security;
alter table public.recipe_ingredients enable row level security;
alter table public.recipe_pool_stats enable row level security;
alter table public.recommendation_sessions enable row level security;
alter table public.user_recipe_interactions enable row level security;

revoke insert, update, delete on public.ingredients, public.ingredient_aliases, public.recipe_pool,
  public.recipe_ingredients, public.recommendation_sessions, public.user_recipe_interactions
  from anon, authenticated;
revoke all on public.recipe_pool_stats from anon, authenticated;

create policy ingredients_read on public.ingredients
  for select to authenticated using (is_active);
create policy aliases_read on public.ingredient_aliases
  for select to authenticated using (true);
create policy recipe_pool_read_public on public.recipe_pool
  for select to authenticated
  using (status in ('probation', 'verified') and not is_private);
create policy recipe_pool_read_own on public.recipe_pool
  for select to authenticated
  using (creator_id = (select auth.uid()) and status in ('draft', 'private', 'archived'));
create policy recipe_ingredients_read on public.recipe_ingredients
  for select to authenticated
  using (exists (
    select 1 from public.recipe_pool r where r.id = recipe_ingredients.recipe_id
  ));
create policy sessions_read_own on public.recommendation_sessions
  for select to authenticated
  using (user_id = (select auth.uid()));
create policy interactions_read_own on public.user_recipe_interactions
  for select to authenticated
  using (user_id = (select auth.uid()));

-- Shared by publish and rederive so the two paths cannot drift.
-- keto and high_protein are the only nutrition tags; ingredient conflicts still remove them.
create function public.recipe_pool_derived_arrays(
  p_recipe_id uuid,
  p_extra_allergens text[],
  p_nutrition_tags text[]
)
returns table (
  core_slugs text[],
  core_family_slugs text[],
  all_ingredient_slugs text[],
  spice_slugs text[],
  allergen_groups text[],
  diet_tags text[]
)
language plpgsql
stable
set search_path = ''
as $$
declare
  v_conflicts text[] := '{}';
  v_from_ingredients text[] := '{}';
  v_extra text[] := coalesce(p_extra_allergens, '{}'::text[]);
  v_nutrition text[] := coalesce(p_nutrition_tags, '{}'::text[]);
begin
  select coalesce(array_agg(distinct ri.ingredient_slug order by ri.ingredient_slug), '{}'::text[])
    into core_slugs
  from public.recipe_ingredients ri
  where ri.recipe_id = p_recipe_id
    and ri.role = 'core'
    and ri.ingredient_slug is not null;

  select coalesce(array_agg(distinct i.family_slug order by i.family_slug), '{}'::text[])
    into core_family_slugs
  from public.recipe_ingredients ri
  join public.ingredients i on i.slug = ri.ingredient_slug
  where ri.recipe_id = p_recipe_id
    and ri.role = 'core';

  select coalesce(array_agg(distinct ri.ingredient_slug order by ri.ingredient_slug), '{}'::text[])
    into all_ingredient_slugs
  from public.recipe_ingredients ri
  where ri.recipe_id = p_recipe_id
    and ri.ingredient_slug is not null;

  select coalesce(array_agg(distinct ri.ingredient_slug order by ri.ingredient_slug), '{}'::text[])
    into spice_slugs
  from public.recipe_ingredients ri
  where ri.recipe_id = p_recipe_id
    and ri.role = 'spice'
    and ri.ingredient_slug is not null;

  select coalesce(array_agg(distinct a order by a), '{}'::text[])
    into v_from_ingredients
  from public.recipe_ingredients ri
  join public.ingredients i on i.slug = ri.ingredient_slug
  cross join lateral unnest(i.allergen_groups) as a
  where ri.recipe_id = p_recipe_id;

  select coalesce(array_agg(distinct g order by g), '{}'::text[])
    into allergen_groups
  from (
    select unnest(v_from_ingredients) as g
    union
    select unnest(v_extra) as g
  ) s
  where g is not null;

  select coalesce(array_agg(distinct c order by c), '{}'::text[])
    into v_conflicts
  from public.recipe_ingredients ri
  join public.ingredients i on i.slug = ri.ingredient_slug
  cross join lateral unnest(i.diet_conflicts) as c
  where ri.recipe_id = p_recipe_id;

  select coalesce(array_agg(distinct tag order by tag), '{}'::text[])
    into diet_tags
  from (
    select unnest(array['vegetarian', 'vegan', 'pescatarian']::text[]) as tag
    union
    select unnest(v_nutrition) as tag
    union
    select 'gluten_free'::text
    where not allergen_groups @> array['gluten']::text[]
  ) candidates
  where tag is not null
    and not v_conflicts @> array[candidates.tag];

  return next;
end;
$$;

create function public.record_recipe_interaction(
  p_recipe_id uuid,
  p_event public.interaction_event,
  p_client_event_id uuid,
  p_session_id uuid default null,
  p_slate_position smallint default null,
  p_report_reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_status public.recipe_pool_status;
  v_today bigint;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'authentication required';
  end if;
  if p_recipe_id is null or p_client_event_id is null or p_event is null then
    raise exception 'recipe interaction is missing required fields';
  end if;
  if p_event = 'impression' then
    raise exception 'impression events are server-written';
  end if;
  if (p_event = 'reported') is distinct from (p_report_reason is not null) then
    raise exception 'report_reason is required exactly when the event is reported';
  end if;
  if p_report_reason is not null
     and p_report_reason not in ('allergen', 'unsafe', 'wrong', 'offensive', 'other') then
    raise exception 'invalid report_reason';
  end if;
  if p_slate_position is not null and (p_slate_position < 0 or p_slate_position > 99) then
    raise exception 'slate_position must be between 0 and 99';
  end if;

  -- One user, any parallel request: the 500 cap and the idempotency key share a lock.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('recipe_interaction'),
    pg_catalog.hashtext(v_uid::text)
  );

  if exists (
    select 1
    from public.user_recipe_interactions existing
    where existing.user_id = v_uid
      and existing.client_event_id = p_client_event_id
  ) then
    return;
  end if;

  -- UTC day. Other meters still use Europe/Sofia; this cap must not follow them.
  select count(*) into v_today
  from public.user_recipe_interactions existing
  where existing.user_id = v_uid
    and existing.created_at >= (
      date_trunc('day', pg_catalog.now() at time zone 'utc') at time zone 'utc'
    );
  if v_today >= 500 then
    raise exception 'recipe interaction daily limit reached';
  end if;

  select r.status into v_status
  from public.recipe_pool r
  where r.id = p_recipe_id
    and (
      (r.status in ('probation', 'verified') and not r.is_private)
      or (r.creator_id = v_uid and r.status in ('draft', 'private', 'archived'))
    );
  if not found then
    raise exception 'recipe is not visible';
  end if;

  if p_session_id is not null and not exists (
    select 1
    from public.recommendation_sessions session_row
    where session_row.id = p_session_id
      and session_row.user_id = v_uid
  ) then
    raise exception 'session is not owned by the caller';
  end if;

  insert into public.user_recipe_interactions (
    user_id,
    recipe_id,
    session_id,
    event,
    slate_position,
    was_exploration,
    client_event_id,
    report_reason
  ) values (
    v_uid,
    p_recipe_id,
    p_session_id,
    p_event,
    p_slate_position,
    v_status = 'probation',
    p_client_event_id,
    p_report_reason
  )
  on conflict (user_id, client_event_id) do nothing;
end;
$$;

create function public.publish_recipe_pool_version(
  p_id uuid,
  p_target public.recipe_pool_status,
  p_extra_allergens text[],
  p_nutrition_tags text[]
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lineage uuid;
  v_row public.recipe_pool;
  v_extra text[];
  v_nutrition text[];
  v_core text[];
  v_core_families text[];
  v_all_slugs text[];
  v_spices text[];
  v_allergens text[];
  v_diets text[];
  v_parent_alpha numeric;
  v_parent_beta numeric;
  v_prior_alpha numeric := 2;
  v_prior_beta numeric := 3;
begin
  select lineage_id into v_lineage
  from public.recipe_pool
  where id = p_id;
  if not found then
    raise exception 'recipe_pool % not found', p_id;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('recipe_pool_lineage'),
    pg_catalog.hashtext(v_lineage::text)
  );

  perform 1
  from public.recipe_pool locked
  where locked.lineage_id = v_lineage
  order by locked.id
  for update;

  select * into v_row
  from public.recipe_pool
  where id = p_id;
  if v_row.status <> 'draft' then
    raise exception 'recipe_pool % is not a draft', p_id;
  end if;

  if p_target is null or p_target not in ('private', 'probation', 'verified', 'blocked') then
    raise exception 'recipe_pool %: % is not a publish target', p_id, p_target;
  end if;
  if p_target = 'verified' and v_row.source <> 'seed' then
    raise exception 'recipe_pool %: only seed drafts can be published as verified', p_id;
  end if;
  if p_target = 'private' and not v_row.is_private then
    raise exception 'recipe_pool % is not private', p_id;
  end if;
  if p_target in ('probation', 'verified') and v_row.is_private then
    raise exception 'recipe_pool % is private', p_id;
  end if;

  v_extra := coalesce(p_extra_allergens, '{}'::text[]);
  v_nutrition := coalesce(p_nutrition_tags, '{}'::text[]);
  if not public.valid_allergen_groups(v_extra) then
    raise exception 'invalid extra allergen groups';
  end if;
  if not public.valid_diet_tags(v_nutrition) then
    raise exception 'invalid nutrition tags';
  end if;
  if exists (
    select 1
    from unnest(v_nutrition) as tag
    where tag not in ('keto', 'high_protein')
  ) then
    raise exception 'nutrition tags must be keto or high_protein';
  end if;

  select coalesce(array_agg(distinct g order by g), '{}'::text[])
    into v_extra
  from unnest(v_extra) as g
  where g is not null;

  if p_target in ('probation', 'verified') and exists (
    select 1
    from public.recipe_ingredients ri
    where ri.recipe_id = p_id
      and (
        ri.ingredient_slug is null
        or ri.mapping_method in ('fuzzy', 'unmapped')
        or (ri.role in ('core', 'secondary', 'aromatic') and ri.mapping_confidence < 0.85)
        or (ri.role in ('staple', 'spice') and ri.mapping_confidence < 0.60)
      )
  ) then
    raise exception 'recipe_pool % is below the public mapping threshold', p_id;
  end if;

  select
    derived.core_slugs,
    derived.core_family_slugs,
    derived.all_ingredient_slugs,
    derived.spice_slugs,
    derived.allergen_groups,
    derived.diet_tags
  into
    v_core,
    v_core_families,
    v_all_slugs,
    v_spices,
    v_allergens,
    v_diets
  from public.recipe_pool_derived_arrays(p_id, v_extra, v_nutrition) derived;

  if p_target in ('probation', 'verified')
     and (cardinality(v_core) < 1 or cardinality(v_core) > 6) then
    raise exception 'recipe_pool % needs between 1 and 6 core ingredients', p_id;
  end if;

  if p_target in ('probation', 'verified') then
    update public.recipe_pool sibling
    set status = 'archived',
        status_reason = 'superseded'
    where sibling.lineage_id = v_row.lineage_id
      and sibling.id <> p_id
      and sibling.status in ('probation', 'verified');
  end if;

  update public.recipe_pool
  set
    status = p_target,
    extra_allergen_groups = v_extra,
    allergen_groups = v_allergens,
    diet_tags = v_diets,
    core_slugs = v_core,
    core_family_slugs = v_core_families,
    all_ingredient_slugs = v_all_slugs,
    spice_slugs = v_spices
  where id = p_id;

  -- seed_rating needs a rating and a count this signature does not carry.
  -- A seed with no parent stats therefore uses the ai_default Beta(2, 3).
  if v_row.parent_version_id is not null then
    select stats.alpha, stats.beta
      into v_parent_alpha, v_parent_beta
    from public.recipe_pool_stats stats
    where stats.recipe_id = v_row.parent_version_id;
    if found then
      v_prior_alpha := round(1 + 0.5 * (v_parent_alpha - 1), 3);
      v_prior_beta := round(1 + 0.5 * (v_parent_beta - 1), 3);
    end if;
  end if;

  insert into public.recipe_pool_stats (
    recipe_id, prior_alpha, prior_beta, alpha, beta
  ) values (
    p_id, v_prior_alpha, v_prior_beta, v_prior_alpha, v_prior_beta
  );
end;
$$;

create function public.fork_recipe_pool_version(p_parent uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lineage uuid;
  v_parent public.recipe_pool;
  v_id uuid;
  v_version int;
  v_hash text;
begin
  select lineage_id into v_lineage
  from public.recipe_pool
  where id = p_parent;
  if not found then
    raise exception 'recipe_pool % not found', p_parent;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('recipe_pool_lineage'),
    pg_catalog.hashtext(v_lineage::text)
  );

  perform 1
  from public.recipe_pool locked
  where locked.lineage_id = v_lineage
  order by locked.id
  for update;

  select * into v_parent
  from public.recipe_pool
  where id = p_parent;

  select coalesce(max(version), 0) + 1 into v_version
  from public.recipe_pool
  where lineage_id = v_lineage;

  v_id := pg_catalog.gen_random_uuid();
  -- Drafts occupy the content unique indexes, so the copy cannot reuse the
  -- parent hash. image_path stays null because a non-null path cannot be replaced.
  v_hash := pg_catalog.md5(v_parent.content_hash || v_id::text)
    || pg_catalog.md5(v_parent.lineage_id::text || ':' || v_version::text);

  insert into public.recipe_pool (
    id,
    lineage_id,
    version,
    parent_version_id,
    status,
    source,
    creator_id,
    is_private,
    privacy_reasons,
    locale,
    title,
    description,
    steps,
    servings,
    total_minutes,
    cuisine,
    meal_types,
    nutrition_per_100g,
    core_slugs,
    core_family_slugs,
    all_ingredient_slugs,
    spice_slugs,
    extra_allergen_groups,
    allergen_groups,
    diet_tags,
    content_hash,
    generation_key,
    model,
    prompt_version,
    external_source_ref,
    image_path,
    status_reason,
    status_changed_at,
    created_at
  ) values (
    v_id,
    v_parent.lineage_id,
    v_version,
    p_parent,
    'draft',
    v_parent.source,
    v_parent.creator_id,
    v_parent.is_private,
    v_parent.privacy_reasons,
    v_parent.locale,
    v_parent.title,
    v_parent.description,
    v_parent.steps,
    v_parent.servings,
    v_parent.total_minutes,
    v_parent.cuisine,
    v_parent.meal_types,
    v_parent.nutrition_per_100g,
    v_parent.core_slugs,
    v_parent.core_family_slugs,
    v_parent.all_ingredient_slugs,
    v_parent.spice_slugs,
    v_parent.extra_allergen_groups,
    v_parent.allergen_groups,
    v_parent.diet_tags,
    v_hash,
    v_parent.generation_key,
    v_parent.model,
    v_parent.prompt_version,
    v_parent.external_source_ref,
    null,
    null,
    pg_catalog.now(),
    pg_catalog.now()
  );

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
    v_id,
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
  from public.recipe_ingredients line
  where line.recipe_id = p_parent
  order by line.position;

  return v_id;
end;
$$;

create function public.rederive_recipe_safety(p_slug text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_recipe record;
  v_nutrition text[];
  v_allergens text[];
  v_diets text[];
begin
  if p_slug is null or p_slug = '' then
    return;
  end if;

  -- Transaction-local. Cleared before return so a later statement cannot ride it.
  perform pg_catalog.set_config('mealbuddy.rederive', 'on', true);

  for v_recipe in
    select id, extra_allergen_groups, allergen_groups, diet_tags
    from public.recipe_pool
    where all_ingredient_slugs @> array[p_slug]::text[]
    order by id
    for update
  loop
    select coalesce(array_agg(distinct tag order by tag), '{}'::text[])
      into v_nutrition
    from unnest(v_recipe.diet_tags) as tag
    where tag in ('keto', 'high_protein');

    select derived.allergen_groups, derived.diet_tags
      into v_allergens, v_diets
    from public.recipe_pool_derived_arrays(
      v_recipe.id,
      v_recipe.extra_allergen_groups,
      v_nutrition
    ) derived;

    if v_allergens is distinct from v_recipe.allergen_groups
       or v_diets is distinct from v_recipe.diet_tags then
      update public.recipe_pool
      set allergen_groups = v_allergens,
          diet_tags = v_diets
      where id = v_recipe.id;
    end if;
  end loop;

  perform pg_catalog.set_config('mealbuddy.rederive', 'off', true);
end;
$$;

create function public.ingredients_rederive_safety()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.rederive_recipe_safety(new.slug);
  return new;
end;
$$;

create trigger ingredients_rederive_safety
after update of allergen_groups, diet_conflicts on public.ingredients
for each row
when (old is distinct from new)
execute function public.ingredients_rederive_safety();

create function public.refresh_recipe_pool_stats(p_since timestamptz)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_since timestamptz := coalesce(p_since, '-infinity'::timestamptz);
  v_ids uuid[];
  v_updated bigint;
  v_theta numeric;
  v_upper numeric;
  rec record;
begin
  select coalesce(array_agg(distinct i.recipe_id), '{}'::uuid[])
    into v_ids
  from public.user_recipe_interactions i
  where i.created_at >= v_since;

  -- Full recompute for recipes touched since p_since. Overlapping windows stay idempotent.
  -- Negative signals beat positive ones. Age weight half-life is 90 days.
  with per_user as (
    select
      e.recipe_id,
      e.user_id,
      case
        when bool_or(e.event in ('disliked', 'reported')) then 0::numeric
        when bool_or(e.event = 'cooked') then 1::numeric
        when bool_or(e.event = 'favorited') then 0.8
        when bool_or(e.event = 'started_cooking') then 0.6
        when bool_or(e.event = 'opened') then 0.3
        when bool_or(e.event = 'skipped') then 0.05
        else 0.15
      end as reward,
      max(e.created_at) as signal_at
    from public.user_recipe_interactions e
    where e.recipe_id = any(v_ids)
      and exists (
        select 1
        from public.user_recipe_interactions imp
        where imp.recipe_id = e.recipe_id
          and imp.user_id = e.user_id
          and imp.event = 'impression'
      )
    group by e.recipe_id, e.user_id
  ),
  weighted as (
    select
      p.recipe_id,
      sum(
        power(
          0.5::numeric,
          greatest(
            0::numeric,
            extract(epoch from (pg_catalog.now() - p.signal_at)) / 86400 / 90
          )
        ) * p.reward
      ) as sum_wr,
      sum(
        power(
          0.5::numeric,
          greatest(
            0::numeric,
            extract(epoch from (pg_catalog.now() - p.signal_at)) / 86400 / 90
          )
        ) * (1 - p.reward)
      ) as sum_w1r
    from per_user p
    group by p.recipe_id
  ),
  counts as (
    select
      touched.recipe_id,
      (
        select count(distinct i.user_id)::int
        from public.user_recipe_interactions i
        where i.recipe_id = touched.recipe_id
          and i.event = 'impression'
      ) as exposures,
      (
        select count(distinct i.user_id)::int
        from public.user_recipe_interactions i
        where i.recipe_id = touched.recipe_id
          and i.event = 'reported'
      ) as reporters
    from unnest(v_ids) as touched(recipe_id)
  )
  update public.recipe_pool_stats s
  set
    alpha = round(s.prior_alpha + coalesce(w.sum_wr, 0), 3),
    beta = round(s.prior_beta + coalesce(w.sum_w1r, 0) + (2 * c.reporters), 3),
    exposures = c.exposures,
    reporters = c.reporters,
    refreshed_at = pg_catalog.now()
  from counts c
  left join weighted w on w.recipe_id = c.recipe_id
  where s.recipe_id = c.recipe_id;

  get diagnostics v_updated = row_count;

  select percentile_cont(0.25) within group (order by s.posterior_mean)
    into v_theta
  from public.recipe_pool_stats s
  join public.recipe_pool r on r.id = s.recipe_id
  where r.status = 'verified';
  v_theta := coalesce(v_theta, 0.25);

  for rec in
    select
      s.recipe_id,
      s.exposures,
      s.reporters,
      s.lower_bound,
      s.alpha,
      s.beta,
      r.status,
      exists (
        select 1
        from public.user_recipe_interactions i
        where i.recipe_id = s.recipe_id
          and i.event = 'reported'
          and i.report_reason in ('allergen', 'unsafe')
      ) as safety_report
    from public.recipe_pool_stats s
    join public.recipe_pool r on r.id = s.recipe_id
    where s.recipe_id = any(v_ids)
    order by s.recipe_id
  loop
    v_upper := rec.alpha / (rec.alpha + rec.beta)
      + 1.2816 * sqrt(
        rec.alpha * rec.beta
        / ((rec.alpha + rec.beta) ^ 2 * (rec.alpha + rec.beta + 1))
      );

    if rec.safety_report or rec.reporters >= 3 then
      update public.recipe_pool
      set status = 'suppressed',
          status_reason = case
            when rec.safety_report then 'safety_report'
            else 'report_threshold'
          end
      where id = rec.recipe_id
        and status in ('probation', 'verified');
    elsif rec.status = 'probation'
          and rec.exposures >= 30
          and rec.lower_bound >= v_theta then
      update public.recipe_pool
      set status = 'verified',
          status_reason = 'promoted'
      where id = rec.recipe_id
        and status = 'probation';
    elsif rec.status = 'probation'
          and rec.exposures >= 20
          and v_upper < v_theta then
      update public.recipe_pool
      set status = 'suppressed',
          status_reason = 'below_quality_bar'
      where id = rec.recipe_id
        and status = 'probation';
    end if;
  end loop;

  return v_updated::int;
end;
$$;

revoke execute on function public.recipe_pool_derived_arrays(uuid, text[], text[])
  from public, anon, authenticated;

revoke execute on function public.record_recipe_interaction(
  uuid, public.interaction_event, uuid, uuid, smallint, text
) from public, anon;
grant execute on function public.record_recipe_interaction(
  uuid, public.interaction_event, uuid, uuid, smallint, text
) to authenticated;

revoke execute on function public.publish_recipe_pool_version(
  uuid, public.recipe_pool_status, text[], text[]
) from public, anon, authenticated;
grant execute on function public.publish_recipe_pool_version(
  uuid, public.recipe_pool_status, text[], text[]
) to service_role;

revoke execute on function public.fork_recipe_pool_version(uuid)
  from public, anon, authenticated;
grant execute on function public.fork_recipe_pool_version(uuid)
  to service_role;

revoke execute on function public.rederive_recipe_safety(text)
  from public, anon, authenticated;
grant execute on function public.rederive_recipe_safety(text)
  to service_role;

revoke execute on function public.refresh_recipe_pool_stats(timestamptz)
  from public, anon, authenticated;
grant execute on function public.refresh_recipe_pool_stats(timestamptz)
  to service_role;

notify pgrst, 'reload schema';
