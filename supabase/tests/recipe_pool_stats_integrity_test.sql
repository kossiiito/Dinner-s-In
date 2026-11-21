-- pgTAP for recipe pool stats integrity.
-- Run this file by path. The older SQL files in this directory are not pgTAP.
-- supabase test db supabase/tests/recipe_pool_stats_integrity_test.sql

begin;

create extension if not exists pgtap with schema extensions;

set local search_path = extensions, public, pg_catalog;

select plan(20);

insert into auth.users (id, aud, role, email)
values
  ('a1111111-1111-4111-8111-111111111111', 'authenticated', 'authenticated', 'pool-creator@example.com'),
  ('b2222222-2222-4222-8222-222222222222', 'authenticated', 'authenticated', 'pool-diner@example.com'),
  ('c3333333-3333-4333-8333-333333333333', 'authenticated', 'authenticated', 'pool-stranger@example.com'),
  ('d4444444-4444-4444-8444-444444444444', 'authenticated', 'authenticated', 'pool-safety@example.com'),
  ('e5555555-5555-4555-8555-555555555555', 'authenticated', 'authenticated', 'pool-owner@example.com'),
  ('a6666666-6666-4666-8666-666666666666', 'authenticated', 'authenticated', 'pool-reporter@example.com');

insert into public.recipe_pool (
  id, lineage_id, status, source, creator_id, is_private,
  title, steps, servings, core_slugs, content_hash
) values
  (
    'f1111111-1111-4111-8111-111111111111',
    'f1111111-1111-4111-8111-111111111111',
    'probation', 'ai_generated', 'a1111111-1111-4111-8111-111111111111', false,
    'Creator plate', '["Cook"]'::jsonb, 2, array['tomato'], repeat('a', 64)
  ),
  (
    'f2222222-2222-4222-8222-222222222222',
    'f2222222-2222-4222-8222-222222222222',
    'probation', 'ai_generated', 'e5555555-5555-4555-8555-555555555555', false,
    'Control plate', '["Cook"]'::jsonb, 2, array['tomato'], repeat('b', 64)
  ),
  (
    'f3333333-3333-4333-8333-333333333333',
    'f3333333-3333-4333-8333-333333333333',
    'probation', 'ai_generated', 'a1111111-1111-4111-8111-111111111111', false,
    'Silent plate', '["Cook"]'::jsonb, 2, array['tomato'], repeat('c', 64)
  ),
  (
    'f4444444-4444-4444-8444-444444444444',
    'f4444444-4444-4444-8444-444444444444',
    'probation', 'ai_generated', 'a1111111-1111-4111-8111-111111111111', false,
    'Report plate', '["Cook"]'::jsonb, 2, array['tomato'], repeat('d', 64)
  ),
  (
    'f5555555-5555-4555-8555-555555555555',
    'f5555555-5555-4555-8555-555555555555',
    'probation', 'ai_generated', 'a1111111-1111-4111-8111-111111111111', false,
    'Safety plate', '["Cook"]'::jsonb, 2, array['tomato'], repeat('e', 64)
  );

insert into public.recipe_pool_stats (recipe_id, prior_alpha, prior_beta, alpha, beta)
select id, 2, 3, 2, 3
from public.recipe_pool
where id in (
  'f1111111-1111-4111-8111-111111111111',
  'f2222222-2222-4222-8222-222222222222',
  'f3333333-3333-4333-8333-333333333333',
  'f4444444-4444-4444-8444-444444444444',
  'f5555555-5555-4555-8555-555555555555'
);

insert into public.user_recipe_interactions (
  user_id, recipe_id, event, client_event_id, report_reason
) values
  ('a1111111-1111-4111-8111-111111111111', 'f1111111-1111-4111-8111-111111111111', 'impression', '11111111-1111-4111-8111-111111111101', null),
  ('a1111111-1111-4111-8111-111111111111', 'f1111111-1111-4111-8111-111111111111', 'cooked', '11111111-1111-4111-8111-111111111102', null),
  ('b2222222-2222-4222-8222-222222222222', 'f1111111-1111-4111-8111-111111111111', 'impression', '11111111-1111-4111-8111-111111111103', null),
  ('b2222222-2222-4222-8222-222222222222', 'f1111111-1111-4111-8111-111111111111', 'cooked', '11111111-1111-4111-8111-111111111104', null),
  ('b2222222-2222-4222-8222-222222222222', 'f2222222-2222-4222-8222-222222222222', 'impression', '11111111-1111-4111-8111-111111111105', null),
  ('b2222222-2222-4222-8222-222222222222', 'f2222222-2222-4222-8222-222222222222', 'cooked', '11111111-1111-4111-8111-111111111106', null),
  ('c3333333-3333-4333-8333-333333333333', 'f3333333-3333-4333-8333-333333333333', 'reported', '11111111-1111-4111-8111-111111111107', 'allergen'),
  ('d4444444-4444-4444-8444-444444444444', 'f5555555-5555-4555-8555-555555555555', 'impression', '11111111-1111-4111-8111-111111111108', null),
  ('d4444444-4444-4444-8444-444444444444', 'f5555555-5555-4555-8555-555555555555', 'reported', '11111111-1111-4111-8111-111111111109', 'allergen'),
  ('a6666666-6666-4666-8666-666666666666', 'f4444444-4444-4444-8444-444444444444', 'impression', '11111111-1111-4111-8111-11111111110a', null);

do $$
begin
  perform set_config(
    'request.jwt.claims',
    '{"sub":"c3333333-3333-4333-8333-333333333333","role":"authenticated"}',
    true
  );
  perform set_config('request.jwt.claim.sub', 'c3333333-3333-4333-8333-333333333333', true);
end $$;

select throws_ok(
  $$select public.record_recipe_interaction(
    'f3333333-3333-4333-8333-333333333333'::uuid,
    'reported',
    '11111111-1111-4111-8111-11111111110b'::uuid,
    null,
    null,
    'wrong'
  )$$,
  'P0001',
  'report requires an impression',
  'a report without an impression is rejected'
);

do $$
begin
  perform public.refresh_recipe_pool_stats(null);
end $$;

select results_eq(
  $$select alpha::text, beta::text, exposures
    from public.recipe_pool_stats
    where recipe_id = 'f1111111-1111-4111-8111-111111111111'$$,
  $$select alpha::text, beta::text, exposures
    from public.recipe_pool_stats
    where recipe_id = 'f2222222-2222-4222-8222-222222222222'$$,
  'creator events do not change rewards or exposures'
);

select is(
  (select exposures from public.recipe_pool_stats where recipe_id = 'f1111111-1111-4111-8111-111111111111'),
  1,
  'only the non-creator impression is an exposure'
);

select is(
  (select count(*)::int
   from public.user_recipe_interactions
   where user_id = 'a1111111-1111-4111-8111-111111111111'
     and recipe_id = 'f1111111-1111-4111-8111-111111111111'
     and event = 'cooked'),
  1,
  'the creator event remains stored'
);

select is(
  (select status::text from public.recipe_pool where id = 'f3333333-3333-4333-8333-333333333333'),
  'probation',
  'a report without an impression does not stop the recipe'
);

select is(
  (select reporters from public.recipe_pool_stats where recipe_id = 'f3333333-3333-4333-8333-333333333333'),
  0,
  'a report without an impression is not counted'
);

select is(
  (select count(*)::int from public.recipe_status_log where recipe_id = 'f3333333-3333-4333-8333-333333333333'),
  0,
  'a report without an impression writes no status transition'
);

select is(
  (select status::text from public.recipe_pool where id = 'f5555555-5555-4555-8555-555555555555'),
  'suppressed',
  'a report with an impression can suppress the recipe'
);

select is(
  (select reporters from public.recipe_pool_stats where recipe_id = 'f5555555-5555-4555-8555-555555555555'),
  1,
  'a report with an impression counts once'
);

select results_eq(
  $$select from_status::text, to_status::text, reason
    from public.recipe_status_log
    where recipe_id = 'f5555555-5555-4555-8555-555555555555'
    order by id$$,
  $$values ('probation'::text, 'suppressed'::text, 'safety_report'::text)$$,
  'the suppression transition is stored'
);

do $$
begin
  create temp table pool_stats_once as
  select
    s.recipe_id,
    s.alpha::text as alpha,
    s.beta::text as beta,
    s.exposures,
    s.reporters,
    r.status::text as status
  from public.recipe_pool_stats s
  join public.recipe_pool r on r.id = s.recipe_id
  where s.recipe_id in (
    'f1111111-1111-4111-8111-111111111111',
    'f2222222-2222-4222-8222-222222222222',
    'f3333333-3333-4333-8333-333333333333',
    'f4444444-4444-4444-8444-444444444444',
    'f5555555-5555-4555-8555-555555555555'
  );
end $$;

do $$
begin
  perform public.refresh_recipe_pool_stats(null);
end $$;

select results_eq(
  $$select recipe_id::text, alpha::text, beta::text, exposures, reporters, status::text
    from public.recipe_pool_stats s
    join public.recipe_pool r on r.id = s.recipe_id
    where s.recipe_id in (
      'f1111111-1111-4111-8111-111111111111',
      'f2222222-2222-4222-8222-222222222222',
      'f3333333-3333-4333-8333-333333333333',
      'f4444444-4444-4444-8444-444444444444',
      'f5555555-5555-4555-8555-555555555555'
    )
    order by recipe_id$$,
  $$select recipe_id::text, alpha, beta, exposures, reporters, status
    from pool_stats_once
    order by recipe_id$$,
  'running refresh again does not change stats or status'
);

select is(
  (select count(*)::int from public.recipe_status_log where recipe_id = 'f5555555-5555-4555-8555-555555555555'),
  1,
  'running refresh again does not append another transition'
);

do $$
declare
  v_i int;
begin
  perform set_config(
    'request.jwt.claims',
    '{"sub":"a6666666-6666-4666-8666-666666666666","role":"authenticated"}',
    true
  );
  perform set_config('request.jwt.claim.sub', 'a6666666-6666-4666-8666-666666666666', true);
  perform public.record_recipe_interaction(
    'f4444444-4444-4444-8444-444444444444'::uuid,
    'reported',
    'ab111111-1111-4111-8111-111111111111'::uuid,
    null,
    null,
    'wrong'
  );
  for v_i in 1..9 loop
    perform public.record_recipe_interaction(
      'f4444444-4444-4444-8444-444444444444'::uuid,
      'reported',
      pg_catalog.gen_random_uuid(),
      null,
      null,
      'wrong'
    );
  end loop;
end $$;

select throws_ok(
  $$select public.record_recipe_interaction(
    'f4444444-4444-4444-8444-444444444444'::uuid,
    'reported',
    'ab111111-1111-4111-8111-111111111112'::uuid,
    null,
    null,
    'wrong'
  )$$,
  'P0001',
  'recipe report daily limit reached',
  'the eleventh report of the UTC day is rejected'
);

select lives_ok(
  $$select public.record_recipe_interaction(
    'f4444444-4444-4444-8444-444444444444'::uuid,
    'reported',
    'ab111111-1111-4111-8111-111111111111'::uuid,
    null,
    null,
    'wrong'
  )$$,
  'replaying a stored report does not raise'
);

select is(
  (select count(*)::int
   from public.user_recipe_interactions
   where user_id = 'a6666666-6666-4666-8666-666666666666'
     and recipe_id = 'f4444444-4444-4444-8444-444444444444'
     and event = 'reported'),
  10,
  'ten reports stay stored after the rejection and the replay'
);

do $$
begin
  update public.recipe_pool
  set status = 'verified',
      status_reason = 'promoted'
  where id = 'f3333333-3333-4333-8333-333333333333';
end $$;

select results_eq(
  $$select from_status::text, to_status::text, reason
    from public.recipe_status_log
    where recipe_id = 'f3333333-3333-4333-8333-333333333333'
    order by id$$,
  $$values ('probation'::text, 'verified'::text, 'promoted'::text)$$,
  'a later status change is stored'
);

select is(
  (select schedule from cron.job where jobname = 'refresh-recipe-pool-stats-incremental'),
  '*/15 * * * *',
  'incremental stats refresh runs every 15 minutes'
);

select ok(
  strpos(
    (select command from cron.job where jobname = 'refresh-recipe-pool-stats-incremental'),
    $$refresh_recipe_pool_stats(now() - interval '20 minutes')$$
  ) > 0,
  'incremental job passes a 20 minute window'
);

select is(
  (select schedule from cron.job where jobname = 'refresh-recipe-pool-stats-nightly'),
  '10 8 * * *',
  'nightly stats refresh runs at 08:10 UTC'
);

select ok(
  strpos(
    (select command from cron.job where jobname = 'refresh-recipe-pool-stats-nightly'),
    'refresh_recipe_pool_stats(null)'
  ) > 0,
  'nightly job recomputes with null'
);

select * from finish();

rollback;
