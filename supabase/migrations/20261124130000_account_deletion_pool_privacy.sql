-- Account deletion removes the creator's private and draft pool rows, lists the
-- favorite illustrations only that account references, and clients lose read access
-- to recipe_pool.creator_id. Public non-draft rows stay; creator_id SET NULL
-- anonymizes them when the profile goes.

-- Same body as 20261024120000 except the DELETE branch: private rows in any status
-- may go while delete_account_pool_rows has switched mealbuddy.account_delete on.
-- Clients have no DELETE on recipe_pool, so only definer code can reach this path.
create or replace function public.recipe_pool_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_allowed boolean;
begin
  if tg_op = 'DELETE' then
    if old.status not in ('draft', 'private')
       and not (
         old.is_private
         -- NULL when the setting was never set in this session, so no plain =.
         and pg_catalog.current_setting('mealbuddy.account_delete', true) is not distinct from 'on'
       ) then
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

-- Deletes the user's private rows (any status) and drafts. Dependents go by cascade:
-- recipe_ingredients, recipe_pool_qa, recipe_pool_stats, recipe_pool_image_attempts,
-- recipe_status_log and every user's interactions. recommendation_serves.recipe_id has
-- no ON DELETE, so serves of these rows go first.
-- A row with a newer version outside this set is skipped: parent_version_id would
-- block its delete. That only happens to a non-private draft forked into a public row;
-- private lineages stay private and keep their creator.
create function public.delete_account_pool_rows(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
  v_serves int;
  v_rows int;
begin
  if p_user_id is null then
    raise exception 'delete_account_pool_rows needs a user';
  end if;

  select coalesce(pg_catalog.array_agg(r.id), '{}'::uuid[]) into v_ids
  from public.recipe_pool r
  where r.creator_id = p_user_id
    and (r.is_private or r.status = 'draft')
    and not exists (
      select 1
      from public.recipe_pool newer
      where newer.lineage_id = r.lineage_id
        and newer.version > r.version
        and not coalesce(
          newer.creator_id = p_user_id and (newer.is_private or newer.status = 'draft'),
          false
        )
    );

  perform pg_catalog.set_config('mealbuddy.account_delete', 'on', true);

  delete from public.recommendation_serves
  where recipe_id = any (v_ids);
  get diagnostics v_serves = row_count;

  -- Re-checked per row: promote_ai_drafts may publish a draft after v_ids was read, and
  -- the guard would refuse it. Such a row stays public and loses its creator later.
  delete from public.recipe_pool
  where id = any (v_ids)
    and (is_private or status = 'draft');
  get diagnostics v_rows = row_count;

  perform pg_catalog.set_config('mealbuddy.account_delete', 'off', true);

  return pg_catalog.jsonb_build_object('recipe_pool', v_rows, 'recommendation_serves', v_serves);
end;
$$;

-- Storage paths of favorite illustrations only this user references: no recipes row
-- holds the picture and no other user's favorite snapshot does. Paths are matched, not
-- whole URLs, so a changed project host cannot make a shared picture look private.
-- The path must sit under the favorite's own recipe folder, as recipe-illustration
-- writes it.
create function public.account_private_illustration_paths(p_user_id uuid)
returns text[]
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_user_id is null then
    raise exception 'account_private_illustration_paths needs a user';
  end if;

  return coalesce((
    select pg_catalog.array_agg(distinct own.path order by own.path)
    from (
      select
        f.recipe_id,
        pg_catalog.substring(
          f.recipe_snapshot ->> 'illustration_url',
          '/storage/v1/object/public/recipe-illustrations/([0-9a-f-]{36}/[0-9a-f-]{36}\.jpg)$'
        ) as path
      from public.favorites f
      where f.user_id = p_user_id
    ) own
    where own.path is not null
      and own.path like own.recipe_id::text || '/%'
      and not exists (
        select 1
        from public.recipes r
        where r.id = own.recipe_id
          and r.body_json ->> 'illustration_url'
            like '%/storage/v1/object/public/recipe-illustrations/' || own.path
      )
      and not exists (
        select 1
        from public.favorites other
        where other.recipe_id = own.recipe_id
          and other.user_id <> p_user_id
          and other.recipe_snapshot ->> 'illustration_url'
            like '%/storage/v1/object/public/recipe-illustrations/' || own.path
      )
  ), '{}'::text[]);
end;
$$;

revoke execute on function public.delete_account_pool_rows(uuid) from public, anon, authenticated;
grant execute on function public.delete_account_pool_rows(uuid) to service_role;

revoke execute on function public.account_private_illustration_paths(uuid) from public, anon, authenticated;
grant execute on function public.account_private_illustration_paths(uuid) to service_role;

-- Clients do not query recipe_pool today (ai-meal-proxy reads it with the service role),
-- but the policies let them, and creator_id ties public AI rows to an account. Every
-- column except creator_id; a new column stays hidden until it is granted here.
-- The RLS policies still filter on creator_id: policy quals need no column grant.
revoke all on table public.recipe_pool from anon, authenticated;
grant select (
  id, lineage_id, version, parent_version_id, status, source, is_private, privacy_reasons,
  locale, title, description, steps, servings, total_minutes, cuisine, meal_types,
  nutrition_per_100g, core_slugs, core_family_slugs, all_ingredient_slugs, spice_slugs,
  extra_allergen_groups, allergen_groups, diet_tags, core_count, content_hash,
  generation_key, model, prompt_version, external_source_ref, image_path, status_reason,
  status_changed_at, created_at
) on table public.recipe_pool to authenticated;

notify pgrst, 'reload schema';
