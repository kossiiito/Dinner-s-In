-- Reports suppress a pool recipe when they are recorded, not up to 15 minutes later
-- at the stats cron. The rule is unchanged from refresh_recipe_pool_stats, which
-- keeps applying it as a backstop:
-- * allergen and unsafe are safety reasons: the first report suppresses, because
--   a wrong allergen or food-safety claim can hurt the next user who cooks it;
-- * any other reason needs 3 distinct reporters. Each report already needs an
--   impression and each user is capped at 10 reports a day, so with 3 one user,
--   or a pair of accounts, cannot hide a recipe for everyone.
-- The reporting user stops seeing the recipe at once: ai-meal-proxy excludes the
-- user's reported recipes from every pool serve.
-- Same signature and body as 20261024210000 plus the suppression block.

create or replace function public.record_recipe_interaction(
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
  v_reports_today bigint;
  v_reporters bigint;
  v_safety_report boolean;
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

  -- Reported events have their own UTC cap and need an impression. Replays returned above.
  if p_event = 'reported' then
    if not exists (
      select 1
      from public.user_recipe_interactions seen
      where seen.user_id = v_uid
        and seen.recipe_id = p_recipe_id
        and seen.event = 'impression'
    ) then
      raise exception 'report requires an impression';
    end if;

    select count(*) into v_reports_today
    from public.user_recipe_interactions existing
    where existing.user_id = v_uid
      and existing.event = 'reported'
      and existing.created_at >= (
        date_trunc('day', pg_catalog.now() at time zone 'utc') at time zone 'utc'
      );
    if v_reports_today >= 10 then
      raise exception 'recipe report daily limit reached';
    end if;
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

  -- Suppress at report time instead of waiting for the stats cron. The row lock
  -- serializes reporters of one recipe, so the third distinct reporter always
  -- sees the other two. Same rule and reasons as refresh_recipe_pool_stats.
  if p_event = 'reported' then
    perform 1
    from public.recipe_pool r
    where r.id = p_recipe_id
    for update;

    select
      count(distinct i.user_id),
      coalesce(bool_or(i.report_reason in ('allergen', 'unsafe')), false)
      into v_reporters, v_safety_report
    from public.user_recipe_interactions i
    where i.recipe_id = p_recipe_id
      and i.event = 'reported'
      and exists (
        select 1
        from public.user_recipe_interactions imp
        where imp.recipe_id = i.recipe_id
          and imp.user_id = i.user_id
          and imp.event = 'impression'
      );

    if v_safety_report or v_reporters >= 3 then
      update public.recipe_pool
      set status = 'suppressed',
          status_reason = case when v_safety_report then 'safety_report' else 'report_threshold' end
      where id = p_recipe_id
        and status in ('probation', 'verified');
    end if;
  end if;
end;
$$;

revoke execute on function public.record_recipe_interaction(
  uuid, public.interaction_event, uuid, uuid, smallint, text
) from public, anon;
grant execute on function public.record_recipe_interaction(
  uuid, public.interaction_event, uuid, uuid, smallint, text
) to authenticated;

notify pgrst, 'reload schema';
