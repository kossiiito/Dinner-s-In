-- pgTAP: a pool serve consumes the meal_generation quota exactly like an AI generation.
-- supabase test db supabase/tests/recipe_pool_serve_quota_test.sql

begin;

create extension if not exists pgtap with schema extensions;

set local search_path = extensions, public, pg_catalog;

select plan(16);

insert into auth.users (id, aud, role, email)
values
  ('a7a7a7a7-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'pool-quota-full@example.com'),
  ('a7a7a7a7-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'pool-quota-fresh@example.com'),
  ('a7a7a7a7-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'pool-quota-premium@example.com'),
  ('a7a7a7a7-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'pool-quota-family@example.com'),
  ('a7a7a7a7-0000-4000-8000-0000000000c1', 'authenticated', 'authenticated', 'pool-quota-creator@example.com');

insert into public.recipe_pool (
  id, lineage_id, status, source, creator_id, is_private,
  title, steps, servings, core_slugs, content_hash
) values
  (
    'b7b7b7b7-0000-4000-8000-000000000001',
    'b7b7b7b7-0000-4000-8000-000000000001',
    'probation', 'ai_generated', 'a7a7a7a7-0000-4000-8000-0000000000c1', false,
    'Quota plate', '["Cook"]'::jsonb, 2, array['tomato'], repeat('7', 64)
  ),
  (
    'b7b7b7b7-0000-4000-8000-000000000002',
    'b7b7b7b7-0000-4000-8000-000000000002',
    'probation', 'ai_generated', 'a7a7a7a7-0000-4000-8000-0000000000c1', false,
    'Second quota plate', '["Cook"]'::jsonb, 2, array['tomato'], repeat('8', 64)
  );

insert into public.recipes (id, cache_key, title, body_json, model) values
  ('d7d7d7d7-0000-4000-8000-000000000001', 'pool:b7b7b7b7-0000-4000-8000-000000000001', 'Quota plate', '{}'::jsonb, 'pool'),
  ('d7d7d7d7-0000-4000-8000-000000000002', 'pool:b7b7b7b7-0000-4000-8000-000000000002', 'Second quota plate', '{}'::jsonb, 'pool');

insert into public.recommendation_sessions (
  id, user_id, context_hash, pantry_mode, exploration_eligible, algorithm_version
)
select
  ('c7c7c7c7-0000-4000-8000-00000000000' || n)::uuid,
  ('a7a7a7a7-0000-4000-8000-00000000000' || n)::uuid,
  repeat('a', 64),
  'mainly_pantry',
  true,
  'pool-serve-1'
from generate_series(1, 4) as n;

-- Five generations today fill the free daily limit for user 1.
insert into public.meal_generations (user_id, plan_tier, status)
select 'a7a7a7a7-0000-4000-8000-000000000001', 'free', 'succeeded'
from generate_series(1, 5);

-- Premium user 3 is past the free daily limit, under the premium one.
insert into public.meal_generations (user_id, plan_tier, status)
select 'a7a7a7a7-0000-4000-8000-000000000003', 'premium', 'succeeded'
from generate_series(1, 5);

-- Family user 4 has used the free family-filtered monthly allowance (15) on earlier days.
insert into public.meal_generations (user_id, plan_tier, status, uses_family_context, created_at)
select 'a7a7a7a7-0000-4000-8000-000000000004', 'free', 'succeeded', true, now() - interval '2 days'
from generate_series(1, 15);

create function pg_temp.serve(
  p_user text,
  p_key text,
  p_recipe text,
  p_tier text default 'free',
  p_daily integer default 5,
  p_monthly integer default 60,
  p_family integer default null,
  p_uses_family boolean default false
)
returns table (recipe_id uuid, replayed boolean)
language sql
as $$
  select s.recipe_id, s.replayed
  from public.record_pool_serve(
    p_user::uuid,
    p_key,
    ('c7c7c7c7-0000-4000-8000-00000000000' || right(p_user, 1))::uuid,
    p_recipe::uuid,
    false,
    ('d7d7d7d7-0000-4000-8000-00000000000' || right(p_recipe, 1))::uuid,
    p_tier,
    now() - interval '1 hour',
    now() - interval '10 days',
    p_daily,
    p_monthly,
    p_family,
    p_uses_family
  ) s
$$;

-- 1. Exhausted daily quota blocks the serve with the AI error name.
select throws_ok(
  $$select * from pg_temp.serve('a7a7a7a7-0000-4000-8000-000000000001', 'full-1', 'b7b7b7b7-0000-4000-8000-000000000001')$$,
  'P0001',
  'pool_quota_exceeded',
  'an exhausted daily quota blocks a pool serve'
);

create temp table quota_detail (detail jsonb);
do $$
declare
  v_detail text;
begin
  perform * from pg_temp.serve('a7a7a7a7-0000-4000-8000-000000000001', 'full-2', 'b7b7b7b7-0000-4000-8000-000000000001');
exception
  when others then
    get stacked diagnostics v_detail = pg_exception_detail;
    insert into quota_detail values (v_detail::jsonb);
end $$;

select is(
  (select detail from quota_detail),
  '{"outcome": "quota_exceeded", "error": "daily_quota_exceeded", "daily": 5, "limit": 5}'::jsonb,
  'the refusal carries the same body reserve_metered_usage returns to the AI path'
);

select is(
  (select count(*)::int from public.recommendation_serves where user_id = 'a7a7a7a7-0000-4000-8000-000000000001'),
  0,
  'a blocked serve records nothing'
);

select is(
  (select count(*)::int from public.meal_generations where user_id = 'a7a7a7a7-0000-4000-8000-000000000001'),
  5,
  'a blocked serve consumes nothing'
);

-- 2. A serve consumes exactly one generation.
select results_eq(
  $$select recipe_id, replayed from pg_temp.serve('a7a7a7a7-0000-4000-8000-000000000002', 'fresh-1', 'b7b7b7b7-0000-4000-8000-000000000001')$$,
  $$values ('b7b7b7b7-0000-4000-8000-000000000001'::uuid, false)$$,
  'a user with quota left is served'
);

select results_eq(
  $$select plan_tier, status, recipe_id, idempotency_key, uses_family_context
    from public.meal_generations
    where user_id = 'a7a7a7a7-0000-4000-8000-000000000002'$$,
  $$values ('free'::text, 'succeeded'::text, 'd7d7d7d7-0000-4000-8000-000000000001'::uuid, null::text, false)$$,
  'the serve writes one succeeded generation that points at the served recipe'
);

-- 3. A replay of the same key returns the recorded serve and does not count again.
select results_eq(
  $$select recipe_id, replayed from pg_temp.serve('a7a7a7a7-0000-4000-8000-000000000002', 'fresh-1', 'b7b7b7b7-0000-4000-8000-000000000002')$$,
  $$values ('b7b7b7b7-0000-4000-8000-000000000001'::uuid, true)$$,
  'a replay returns the recorded recipe'
);

select is(
  (select count(*)::int from public.meal_generations where user_id = 'a7a7a7a7-0000-4000-8000-000000000002'),
  1,
  'a replay does not count again'
);

-- 4. A refused serve consumes nothing.
select throws_ok(
  $$select * from pg_temp.serve('a7a7a7a7-0000-4000-8000-000000000002', 'fresh-2', 'b7b7b7b7-0000-4000-8000-000000000001')$$,
  'P0001',
  'pool_serve_duplicate',
  'a recipe already in the session is refused'
);

select is(
  (select count(*)::int from public.meal_generations where user_id = 'a7a7a7a7-0000-4000-8000-000000000002'),
  1,
  'a refused serve consumes nothing'
);

-- 5. Replays are answered before the quota check, like an AI replay.
insert into public.meal_generations (user_id, plan_tier, status)
select 'a7a7a7a7-0000-4000-8000-000000000002', 'free', 'succeeded'
from generate_series(1, 4);

select results_eq(
  $$select recipe_id, replayed from pg_temp.serve('a7a7a7a7-0000-4000-8000-000000000002', 'fresh-1', 'b7b7b7b7-0000-4000-8000-000000000001')$$,
  $$values ('b7b7b7b7-0000-4000-8000-000000000001'::uuid, true)$$,
  'a replay is still answered when the quota is now full'
);

-- 6. Premium limits are the premium ones.
select results_eq(
  $$select recipe_id, replayed from pg_temp.serve('a7a7a7a7-0000-4000-8000-000000000003', 'premium-1', 'b7b7b7b7-0000-4000-8000-000000000001', 'premium', 40, 600)$$,
  $$values ('b7b7b7b7-0000-4000-8000-000000000001'::uuid, false)$$,
  'premium is served past the free daily limit'
);

-- 7. The free family-filtered monthly limit applies to pool serves with family context.
select throws_ok(
  $$select * from pg_temp.serve('a7a7a7a7-0000-4000-8000-000000000004', 'family-1', 'b7b7b7b7-0000-4000-8000-000000000001', 'free', 5, 60, 15, true)$$,
  'P0001',
  'pool_quota_exceeded',
  'the family-filtered limit blocks a family-context pool serve'
);

-- 8. Limits are required: a caller cannot serve without a quota.
select throws_ok(
  $$select * from pg_temp.serve('a7a7a7a7-0000-4000-8000-000000000004', 'family-2', 'b7b7b7b7-0000-4000-8000-000000000001', 'free', null, 60)$$,
  'P0001',
  'pool_serve_session',
  'a missing daily limit is rejected'
);

select ok(
  to_regprocedure('public.record_pool_serve(uuid, text, uuid, uuid, boolean, uuid)') is null,
  'the unmetered signature is gone'
);

select ok(
  not has_function_privilege(
    'authenticated',
    'public.record_pool_serve(uuid, text, uuid, uuid, boolean, uuid, text, timestamptz, timestamptz, integer, integer, integer, boolean)',
    'execute'
  ),
  'clients cannot call the metered serve'
);

select * from finish();

rollback;
