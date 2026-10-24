-- New plated-food pictures only. A recipe that already has illustration_url
-- is returned without a row, so the next person does not pay again.
-- pending, succeeded, and failed all count: the image request is already billed.

create table public.recipe_illustration_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  recipe_id uuid not null,
  plan_tier text not null
    constraint recipe_illustration_usage_plan_tier_check check (plan_tier in ('free', 'premium')),
  status text not null default 'pending'
    constraint recipe_illustration_usage_status_check check (status in ('pending', 'succeeded', 'failed')),
  created_at timestamptz not null default now()
);

create index recipe_illustration_usage_user_created_idx
  on public.recipe_illustration_usage (user_id, created_at desc);

comment on table public.recipe_illustration_usage is
  'One row per new picture attempt. A saved picture is served without inserting a row.';

alter table public.recipe_illustration_usage enable row level security;

revoke all on table public.recipe_illustration_usage from public, anon, authenticated;
grant select on table public.recipe_illustration_usage to authenticated;

create policy recipe_illustration_usage_select_own
  on public.recipe_illustration_usage
  for select
  to authenticated
  using (auth.uid() = user_id);

-- One in-flight shared picture per recipe. Released when the attempt finishes.
-- A row older than 3 minutes is stale: the image call times out at 90 seconds.
create table public.recipe_illustration_claims (
  recipe_id uuid primary key,
  user_id uuid not null,
  usage_id uuid not null references public.recipe_illustration_usage (id) on delete cascade,
  created_at timestamptz not null default now()
);

create index recipe_illustration_claims_usage_id_idx
  on public.recipe_illustration_claims (usage_id);

alter table public.recipe_illustration_claims enable row level security;

revoke all on table public.recipe_illustration_claims from public, anon, authenticated;

create or replace function public.begin_recipe_illustration(
  p_user_id uuid,
  p_recipe_id uuid,
  p_plan_tier text,
  p_month_start timestamptz,
  p_monthly_limit integer,
  p_claim boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_url text;
  v_claim record;
  v_pending boolean;
  v_monthly bigint;
  v_id uuid;
begin
  if p_user_id is null or p_recipe_id is null then
    raise exception 'invalid_reservation' using errcode = '22023';
  end if;
  if p_plan_tier is null or p_plan_tier not in ('free', 'premium') then
    raise exception 'invalid_reservation' using errcode = '22023';
  end if;
  if p_month_start is null or p_monthly_limit is null or p_monthly_limit < 0 then
    raise exception 'invalid_reservation' using errcode = '22023';
  end if;

  -- User lock first, then recipe lock. Same order on every call.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext(p_user_id::text),
    pg_catalog.hashtext('recipe_illustration')
  );
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext(p_recipe_id::text),
    pg_catalog.hashtext('recipe_illustration_recipe')
  );

  if coalesce(p_claim, false) then
    select nullif(btrim(body_json ->> 'illustration_url'), '')
      into v_url
    from public.recipes
    where id = p_recipe_id;

    if v_url is not null then
      delete from public.recipe_illustration_claims where recipe_id = p_recipe_id;
      return jsonb_build_object('outcome', 'ready', 'illustration_url', v_url);
    end if;

    select recipe_id, user_id, usage_id, created_at
      into v_claim
    from public.recipe_illustration_claims
    where recipe_id = p_recipe_id
    for update;

    if found then
      if v_claim.created_at > now() - interval '3 minutes' then
        return jsonb_build_object('outcome', 'in_progress', 'id', v_claim.usage_id);
      end if;

      select exists (
        select 1
        from public.recipe_illustration_usage
        where id = v_claim.usage_id
          and status = 'pending'
      )
      into v_pending;

      if v_claim.user_id = p_user_id and v_pending then
        update public.recipe_illustration_claims
          set created_at = now()
        where recipe_id = p_recipe_id;
        return jsonb_build_object('outcome', 'reserved', 'id', v_claim.usage_id);
      end if;

      update public.recipe_illustration_usage
        set status = 'failed'
      where id = v_claim.usage_id
        and status = 'pending';

      delete from public.recipe_illustration_claims where recipe_id = p_recipe_id;
    end if;
  end if;

  select count(*)
    into v_monthly
  from public.recipe_illustration_usage
  where user_id = p_user_id
    and created_at >= p_month_start;

  if v_monthly >= p_monthly_limit then
    return jsonb_build_object(
      'outcome', 'quota_exceeded',
      'error', 'illustration_quota_exceeded',
      'monthly', v_monthly,
      'limit', p_monthly_limit
    );
  end if;

  insert into public.recipe_illustration_usage (user_id, recipe_id, plan_tier, status)
  values (p_user_id, p_recipe_id, p_plan_tier, 'pending')
  returning id into v_id;

  if coalesce(p_claim, false) then
    insert into public.recipe_illustration_claims (recipe_id, user_id, usage_id)
    values (p_recipe_id, p_user_id, v_id);
  end if;

  return jsonb_build_object('outcome', 'reserved', 'id', v_id);
end;
$$;

comment on function public.begin_recipe_illustration(uuid, uuid, text, timestamptz, integer, boolean) is
  'Return a saved shared picture, a fresh claim, or one pending usage row. service_role only.';

revoke all on function public.begin_recipe_illustration(uuid, uuid, text, timestamptz, integer, boolean)
  from public, anon, authenticated;

grant execute on function public.begin_recipe_illustration(uuid, uuid, text, timestamptz, integer, boolean)
  to service_role;
