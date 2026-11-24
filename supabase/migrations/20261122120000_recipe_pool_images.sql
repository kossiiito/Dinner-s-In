-- Pool images: one attempt row per generation try, a claim RPC for the worker and a
-- finish RPC that sets recipe_pool.image_path exactly once.
-- Only public probation and verified rows qualify. Private rows can never reach those
-- statuses (is_private is immutable), and the filters below repeat the check anyway.

create table public.recipe_pool_image_attempts (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.recipe_pool (id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'succeeded', 'failed')),
  image_path text,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);

-- One in-flight attempt per row. This is what keeps two workers off the same recipe.
create unique index recipe_pool_image_attempts_one_pending_idx
  on public.recipe_pool_image_attempts (recipe_id)
  where status = 'pending';

create index recipe_pool_image_attempts_created_idx
  on public.recipe_pool_image_attempts (created_at);

create index recipe_pool_image_attempts_recipe_idx
  on public.recipe_pool_image_attempts (recipe_id, status);

comment on table public.recipe_pool_image_attempts is
  'One row per pool image generation try. Every attempt counts toward the daily cap, failures included.';

alter table public.recipe_pool_image_attempts enable row level security;
revoke all on table public.recipe_pool_image_attempts from public, anon, authenticated;

-- Marks stale attempts failed, then claims up to p_batch rows for p_daily_cap's remainder.
-- A row is skipped while an attempt is pending, for 30 minutes after a failure, and for good
-- after 3 failures. Verified rows come first, then older rows.
create function public.claim_pool_image_jobs(p_daily_cap int, p_batch int)
returns table (
  attempt_id uuid,
  recipe_id uuid,
  title text,
  steps jsonb,
  ingredient_names text[]
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- UTC day, like the other pool caps.
  v_day_start timestamptz := date_trunc('day', pg_catalog.now() at time zone 'utc') at time zone 'utc';
  v_remaining int;
  v_limit int;
  v_row record;
  v_attempt uuid;
begin
  if p_daily_cap is null or p_daily_cap < 1 or p_batch is null or p_batch not between 1 and 10 then
    raise exception 'pool image claim needs a positive cap and a batch of 1 to 10';
  end if;

  -- One lock for all claims: the cap is a count, so parallel workers must queue.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('pool_image_claim'));

  -- The image call times out at 90 seconds, so a 5 minute old attempt is dead.
  update public.recipe_pool_image_attempts a
  set status = 'failed',
      finished_at = pg_catalog.now()
  where a.status = 'pending'
    and a.created_at < pg_catalog.now() - interval '5 minutes';

  select p_daily_cap - count(*)::int
    into v_remaining
  from public.recipe_pool_image_attempts a
  where a.created_at >= v_day_start;

  v_limit := least(p_batch, v_remaining);
  if v_limit < 1 then
    return;
  end if;

  for v_row in
    select r.id, r.title, r.steps
    from public.recipe_pool r
    where r.status in ('probation', 'verified')
      and not r.is_private
      and r.image_path is null
      and not exists (
        select 1
        from public.recipe_pool_image_attempts a
        where a.recipe_id = r.id
          and a.status = 'pending'
      )
      and (
        select count(*)
        from public.recipe_pool_image_attempts a
        where a.recipe_id = r.id
          and a.status = 'failed'
      ) < 3
      and not exists (
        select 1
        from public.recipe_pool_image_attempts a
        where a.recipe_id = r.id
          and a.status = 'failed'
          and a.finished_at > pg_catalog.now() - interval '30 minutes'
      )
    order by (r.status = 'verified') desc, r.created_at, r.id
    limit v_limit
    for update of r skip locked
  loop
    insert into public.recipe_pool_image_attempts (recipe_id)
    values (v_row.id)
    returning id into v_attempt;

    attempt_id := v_attempt;
    recipe_id := v_row.id;
    title := v_row.title;
    steps := v_row.steps;
    ingredient_names := coalesce((
      select array_agg(i.display_name order by i.position)
      from public.recipe_ingredients i
      where i.recipe_id = v_row.id
    ), '{}'::text[]);
    return next;
  end loop;
end;
$$;

-- Records one attempt. With p_ok true it sets image_path, but only while the attempt is still
-- pending and the row is still a public probation or verified row without an image.
-- False means nothing was stored and the caller must delete its uploaded object.
create function public.finish_pool_image(p_attempt_id uuid, p_ok boolean, p_path text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_attempt record;
  v_row record;
begin
  select a.id, a.recipe_id, a.status
    into v_attempt
  from public.recipe_pool_image_attempts a
  where a.id = p_attempt_id
  for update;

  if not found or v_attempt.status <> 'pending' then
    return false;
  end if;

  if not coalesce(p_ok, false) then
    update public.recipe_pool_image_attempts
    set status = 'failed', finished_at = pg_catalog.now()
    where id = v_attempt.id;
    return true;
  end if;

  select r.id, r.status, r.is_private, r.image_path
    into v_row
  from public.recipe_pool r
  where r.id = v_attempt.recipe_id
  for update;

  if not found
     or v_row.status not in ('probation', 'verified')
     or v_row.is_private
     or v_row.image_path is not null
     or p_path is null
     or p_path !~ ('^pool/' || v_row.id::text || '/[0-9a-f-]{36}\.jpg$') then
    update public.recipe_pool_image_attempts
    set status = 'failed', finished_at = pg_catalog.now()
    where id = v_attempt.id;
    return false;
  end if;

  update public.recipe_pool
  set image_path = p_path
  where id = v_row.id;

  update public.recipe_pool_image_attempts
  set status = 'succeeded', image_path = p_path, finished_at = pg_catalog.now()
  where id = v_attempt.id;

  return true;
end;
$$;

revoke execute on function public.claim_pool_image_jobs(int, int)
  from public, anon, authenticated;
grant execute on function public.claim_pool_image_jobs(int, int) to service_role;

revoke execute on function public.finish_pool_image(uuid, boolean, text)
  from public, anon, authenticated;
grant execute on function public.finish_pool_image(uuid, boolean, text) to service_role;
