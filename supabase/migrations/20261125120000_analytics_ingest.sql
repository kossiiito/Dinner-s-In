-- Product analytics ingest.
--
-- 1. profiles.analytics_opt_in: per-account consent, off by default. The user
--    sets it on their own profile row (profiles_update_own).
-- 2. track_events(jsonb): the only client write path into analytics_events.
--    Clients have no insert policy since 20261124140000; table grants are
--    revoked here as well so a future policy cannot reopen direct writes.
-- 3. purge_old_analytics_events(): daily pg_cron purge of rows older than
--    180 days (§11 retention). Account deletion purges a user's rows earlier.

alter table public.profiles
  add column analytics_opt_in boolean not null default false;

revoke insert, update, delete on public.analytics_events from anon, authenticated;

/*
 * track_events(p_events) -> number of rows stored.
 *
 * Privacy contract: no PII. Event names come from a fixed allowlist and every
 * prop is an enum string, a boolean or a bounded integer count, with the exact
 * key set declared below. There is no free-text field, so emails, names,
 * recipe titles, ingredient or pantry names, allergen and diet lists and
 * nutrition values cannot be stored. The user is auth.uid(); a user_id or any
 * other extra key in the payload is rejected, never read.
 *
 * Consent: if the caller has not opted in, a valid batch is accepted and
 * nothing is stored (returns 0), so a client bug cannot record an opted-out
 * account.
 *
 * Limits: 1-20 events, 4 KiB of JSON per call, 120 stored events per user per
 * minute (advisory lock per user, so parallel calls cannot overshoot).
 *
 * Errors carry a fixed code as the message and nothing else:
 * not_authenticated (42501), invalid_batch, batch_too_large,
 * payload_too_large, invalid_event (22023), rate_limited (P0001).
 */
create or replace function public.track_events(p_events jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- Prop specs: an array is an enum of allowed strings, "bool" a boolean,
  -- "count" an integer 0-500.
  v_schema constant jsonb := '{
    "app_open": {},
    "recipe_generated": {"source": ["ai", "pool", "cache"]},
    "cooking_started": {},
    "cook_mode_completed": {},
    "pantry_item_added": {"count": "count", "via": ["manual", "receipt"]},
    "receipt_scanned": {"success": "bool"},
    "paywall_view": {},
    "subscribe_started": {"plan": ["monthly", "yearly"]},
    "subscribe_success": {"plan": ["monthly", "yearly"]},
    "subscribe_failed": {"plan": ["monthly", "yearly"]},
    "dinner_share_created": {},
    "dinner_share_joined": {}
  }'::jsonb;
  v_uid uuid := auth.uid();
  v_count integer;
  v_event jsonb;
  v_spec jsonb;
  v_props jsonb;
  v_prop record;
  v_prop_spec jsonb;
  v_recent integer;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  if p_events is null or jsonb_typeof(p_events) <> 'array' then
    raise exception 'invalid_batch' using errcode = '22023';
  end if;
  v_count := jsonb_array_length(p_events);
  if v_count = 0 then
    raise exception 'invalid_batch' using errcode = '22023';
  end if;
  if v_count > 20 then
    raise exception 'batch_too_large' using errcode = '22023';
  end if;
  if octet_length(p_events::text) > 4096 then
    raise exception 'payload_too_large' using errcode = '22023';
  end if;

  for v_event in select value from jsonb_array_elements(p_events) loop
    if jsonb_typeof(v_event) <> 'object'
       or exists (select 1 from jsonb_object_keys(v_event) k where k not in ('name', 'props'))
       or jsonb_typeof(v_event -> 'name') is distinct from 'string'
       or not (v_schema ? (v_event ->> 'name'))
       or jsonb_typeof(v_event -> 'props') is distinct from 'object' then
      raise exception 'invalid_event' using errcode = '22023';
    end if;

    v_spec := v_schema -> (v_event ->> 'name');
    v_props := v_event -> 'props';

    -- Exact key set: nothing undeclared, nothing missing.
    if (select count(*) from jsonb_object_keys(v_props)) <> (select count(*) from jsonb_object_keys(v_spec))
       or exists (select 1 from jsonb_object_keys(v_props) k where not (v_spec ? k)) then
      raise exception 'invalid_event' using errcode = '22023';
    end if;

    for v_prop in select key, value from jsonb_each(v_props) loop
      v_prop_spec := v_spec -> v_prop.key;
      if jsonb_typeof(v_prop_spec) = 'array' then
        if jsonb_typeof(v_prop.value) <> 'string' or not (v_prop_spec ? (v_prop.value #>> '{}')) then
          raise exception 'invalid_event' using errcode = '22023';
        end if;
      elsif v_prop_spec = '"bool"'::jsonb then
        if jsonb_typeof(v_prop.value) <> 'boolean' then
          raise exception 'invalid_event' using errcode = '22023';
        end if;
      elsif v_prop_spec = '"count"'::jsonb then
        if jsonb_typeof(v_prop.value) <> 'number'
           or (v_prop.value #>> '{}')::numeric <> trunc((v_prop.value #>> '{}')::numeric)
           or (v_prop.value #>> '{}')::numeric not between 0 and 500 then
          raise exception 'invalid_event' using errcode = '22023';
        end if;
      else
        raise exception 'invalid_event' using errcode = '22023';
      end if;
    end loop;
  end loop;

  if not coalesce((select p.analytics_opt_in from public.profiles p where p.id = v_uid), false) then
    return 0;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('track_events:' || v_uid::text, 0));
  select count(*) into v_recent
  from public.analytics_events e
  where e.user_id = v_uid and e.created_at > now() - interval '1 minute';
  if v_recent + v_count > 120 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  insert into public.analytics_events (user_id, event_name, properties)
  select v_uid, e.value ->> 'name', e.value -> 'props'
  from jsonb_array_elements(p_events) with ordinality as e(value, ord)
  order by e.ord;

  return v_count;
end;
$$;

revoke all on function public.track_events(jsonb) from public, anon;
grant execute on function public.track_events(jsonb) to authenticated;

create or replace function public.purge_old_analytics_events()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deleted integer;
begin
  delete from public.analytics_events where created_at < now() - interval '180 days';
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke all on function public.purge_old_analytics_events() from public, anon, authenticated;

-- pg_cron is created in 20261024211000_recipe_pool_stats_cron.sql.
select cron.schedule(
  'purge-analytics-events',
  '40 3 * * *',
  $$select public.purge_old_analytics_events()$$
);
