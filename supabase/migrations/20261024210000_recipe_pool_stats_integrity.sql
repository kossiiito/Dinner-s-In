-- Stats ignore creator events and reports that have no impression.
-- Status changes are appended by a new trigger. The before-update guard is unchanged.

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
end;
$$;

create or replace function public.refresh_recipe_pool_stats(p_since timestamptz)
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
  -- Creator events stay stored, but they do not move rewards or exposures.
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
    join public.recipe_pool recipe on recipe.id = e.recipe_id
    where e.recipe_id = any(v_ids)
      and e.user_id is distinct from recipe.creator_id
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
        join public.recipe_pool recipe on recipe.id = i.recipe_id
        where i.recipe_id = touched.recipe_id
          and i.event = 'impression'
          and i.user_id is distinct from recipe.creator_id
      ) as exposures,
      (
        select count(distinct i.user_id)::int
        from public.user_recipe_interactions i
        where i.recipe_id = touched.recipe_id
          and i.event = 'reported'
          and exists (
            select 1
            from public.user_recipe_interactions imp
            where imp.recipe_id = i.recipe_id
              and imp.user_id = i.user_id
              and imp.event = 'impression'
          )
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
          and exists (
            select 1
            from public.user_recipe_interactions imp
            where imp.recipe_id = i.recipe_id
              and imp.user_id = i.user_id
              and imp.event = 'impression'
          )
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

revoke execute on function public.record_recipe_interaction(
  uuid, public.interaction_event, uuid, uuid, smallint, text
) from public, anon;
grant execute on function public.record_recipe_interaction(
  uuid, public.interaction_event, uuid, uuid, smallint, text
) to authenticated;

revoke execute on function public.refresh_recipe_pool_stats(timestamptz)
  from public, anon, authenticated;
grant execute on function public.refresh_recipe_pool_stats(timestamptz)
  to service_role;

create table public.recipe_status_log (
  id bigint generated always as identity primary key,
  recipe_id uuid not null references public.recipe_pool (id) on delete cascade,
  from_status public.recipe_pool_status not null,
  to_status public.recipe_pool_status not null,
  reason text check (length(reason) <= 200),
  changed_at timestamptz not null,
  check (from_status <> to_status)
);

create index recipe_status_log_recipe_idx
  on public.recipe_status_log (recipe_id, changed_at);

alter table public.recipe_status_log enable row level security;

revoke all on public.recipe_status_log from public, anon, authenticated;

create function public.recipe_pool_log_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.recipe_status_log (
    recipe_id, from_status, to_status, reason, changed_at
  ) values (
    new.id, old.status, new.status, new.status_reason, new.status_changed_at
  );
  return null;
end;
$$;

create trigger recipe_pool_log_status
after update of status on public.recipe_pool
for each row
when (old.status is distinct from new.status)
execute function public.recipe_pool_log_status();

revoke all on function public.recipe_pool_log_status() from public, anon, authenticated;
grant execute on function public.recipe_pool_log_status() to service_role;

notify pgrst, 'reload schema';
