-- pgTAP for AI pool drafts, the QA gate and creator-signal promotion.
-- supabase test db supabase/tests/recipe_pool_ai_drafts_test.sql

begin;

create extension if not exists pgtap with schema extensions;

set local search_path = extensions, public, pg_catalog;

select plan(36);

insert into auth.users (id, aud, role, email)
values
  ('a7111111-1111-4111-8111-111111111111', 'authenticated', 'authenticated', 'ai-draft-a@example.com'),
  ('b7222222-2222-4222-8222-222222222222', 'authenticated', 'authenticated', 'ai-draft-b@example.com'),
  ('c7333333-3333-4333-8333-333333333333', 'authenticated', 'authenticated', 'ai-draft-cap@example.com');

-- Fifty AI rows today for the cap user. Distinct hashes so the public unique index allows them.
insert into public.recipe_pool (source, creator_id, is_private, title, steps, servings, content_hash)
select 'ai_generated', 'c7333333-3333-4333-8333-333333333333', false,
  'Cap plate ' || n, '["Cook"]'::jsonb, 2, md5('cap' || n) || md5('cap-b' || n)
from generate_series(1, 50) as n;

create temp table t_lines (name text primary key, lines jsonb) on commit drop;
insert into t_lines values
  ('clean', '[
    {"position":0,"raw_text":"200 g spaghetti","display_name":"Spaghetti","ingredient_slug":"spaghetti","role":"core","amount":200,"unit":"g","is_to_taste":false,"is_optional":false,"preparation":null,"us_display_hint":null,"mapping_method":"exact","mapping_confidence":0.95},
    {"position":1,"raw_text":"2 tomatoes","display_name":"Tomato","ingredient_slug":"tomato","role":"core","amount":2,"unit":"piece","is_to_taste":false,"is_optional":false,"preparation":null,"us_display_hint":"piece","mapping_method":"exact","mapping_confidence":0.95},
    {"position":2,"raw_text":"salt to taste","display_name":"Salt","ingredient_slug":"salt","role":"staple","amount":null,"unit":null,"is_to_taste":true,"is_optional":false,"preparation":null,"us_display_hint":null,"mapping_method":"exact","mapping_confidence":0.9}
  ]'::jsonb),
  ('no_core', '[
    {"position":0,"raw_text":"salt to taste","display_name":"Salt","ingredient_slug":"salt","role":"staple","amount":null,"unit":null,"is_to_taste":true,"is_optional":false,"preparation":null,"us_display_hint":null,"mapping_method":"exact","mapping_confidence":0.9}
  ]'::jsonb);

create function pg_temp.recipe(p_title text, p_hash text)
returns jsonb
language sql
as $$
  select jsonb_build_object(
    'title', p_title,
    'steps', '["Boil the pasta.", "Toss with tomato."]'::jsonb,
    'servings', 2,
    'total_minutes', 25,
    'nutrition_per_100g', '{"calories":150,"protein_g":5,"carbs_g":28,"fat_g":2}'::jsonb,
    'content_hash', p_hash,
    'generation_key', 'cache-key-' || p_title,
    'model', 'test-model',
    'prompt_version', 'v8'
  )
$$;

select has_table('public', 'recipe_pool_qa', 'recipe_pool_qa exists');

select is(
  public.create_ai_pool_draft(
    'd7000001-0000-4000-8000-000000000001',
    'a7111111-1111-4111-8111-111111111111',
    1000,
    pg_temp.recipe('Tomato spaghetti', repeat('1', 64)),
    (select lines from t_lines where name = 'clean'),
    '{}',
    array['sesame'],
    '{}'
  ),
  'd7000001-0000-4000-8000-000000000001'::uuid,
  'a clean draft returns its preallocated id'
);

select results_eq(
  $$select status::text, source::text, is_private, description, meal_types, generation_key,
      model, prompt_version, total_minutes::int, extra_allergen_groups
    from public.recipe_pool where id = 'd7000001-0000-4000-8000-000000000001'$$,
  $$values ('draft', 'ai_generated', false, null::text, '{}'::text[], 'cache-key-Tomato spaghetti',
      'test-model', 'v8', 25, array['sesame'])$$,
  'the draft row records source, generation key, model, prompt version and extras'
);

select is(
  (select count(*)::int from public.recipe_ingredients where recipe_id = 'd7000001-0000-4000-8000-000000000001'),
  3,
  'the draft lines are inserted'
);

select results_eq(
  $$select passed, reasons from public.recipe_pool_qa where recipe_id = 'd7000001-0000-4000-8000-000000000001'$$,
  $$values (true, '{}'::text[])$$,
  'a clean QA row passes'
);

select is(
  public.create_ai_pool_draft(
    'd7000002-0000-4000-8000-000000000002',
    'a7111111-1111-4111-8111-111111111111',
    1000,
    pg_temp.recipe('Private spaghetti', repeat('2', 64)),
    (select lines from t_lines where name = 'clean'),
    array['custom_text'],
    '{}',
    '{}'
  ),
  'd7000002-0000-4000-8000-000000000002'::uuid,
  'a private draft returns its id'
);

select results_eq(
  $$select status::text, is_private, privacy_reasons
    from public.recipe_pool where id = 'd7000002-0000-4000-8000-000000000002'$$,
  $$values ('private', true, array['custom_text'])$$,
  'privacy reasons publish the row as private'
);

select is(
  public.create_ai_pool_draft(
    'd7000003-0000-4000-8000-000000000003',
    'b7222222-2222-4222-8222-222222222222',
    1000,
    pg_temp.recipe('Tomato spaghetti copy', repeat('1', 64)),
    (select lines from t_lines where name = 'clean'),
    '{}',
    '{}',
    '{}'
  ),
  null::uuid,
  'a public content hash conflict returns null'
);

select is(
  (select count(*)::int from public.recipe_pool where id = 'd7000003-0000-4000-8000-000000000003'),
  0,
  'a hash conflict writes no row'
);

select is(
  public.create_ai_pool_draft(
    'd7000004-0000-4000-8000-000000000004',
    'b7222222-2222-4222-8222-222222222222',
    1000,
    pg_temp.recipe('Flagged spaghetti', repeat('4', 64)),
    (select lines from t_lines where name = 'clean'),
    '{}',
    '{}',
    array['pii', 'moderation_unavailable']
  ),
  'd7000004-0000-4000-8000-000000000004'::uuid,
  'a QA-failed draft is still stored'
);

select results_eq(
  $$select passed, reasons from public.recipe_pool_qa where recipe_id = 'd7000004-0000-4000-8000-000000000004'$$,
  $$values (false, array['pii', 'moderation_unavailable'])$$,
  'a failed QA row keeps its reasons'
);

select is(
  public.create_ai_pool_draft(
    'd7000005-0000-4000-8000-000000000005',
    'c7333333-3333-4333-8333-333333333333',
    1000,
    pg_temp.recipe('Over the cap', repeat('5', 64)),
    (select lines from t_lines where name = 'clean'),
    '{}',
    '{}',
    '{}'
  ),
  null::uuid,
  'the 50 per user per UTC day cap returns null'
);

select is(
  public.create_ai_pool_draft(
    'd7000006-0000-4000-8000-000000000006',
    'b7222222-2222-4222-8222-222222222222',
    1,
    pg_temp.recipe('Global cap', repeat('6', 64)),
    (select lines from t_lines where name = 'clean'),
    '{}',
    '{}',
    '{}'
  ),
  null::uuid,
  'the global daily cap returns null'
);

select is(
  (select count(*)::int from public.recipe_pool where id in (
    'd7000005-0000-4000-8000-000000000005', 'd7000006-0000-4000-8000-000000000006'
  )),
  0,
  'capped calls write no row'
);

select throws_ok(
  $$select public.create_ai_pool_draft(
    'd7000007-0000-4000-8000-000000000007', null, 1000,
    pg_temp.recipe('No creator', repeat('7', 64)),
    (select lines from t_lines where name = 'clean'), '{}', '{}', '{}'
  )$$,
  'P0001',
  'ai pool draft needs an id, a creator and a positive cap',
  'a missing creator is rejected'
);

select throws_ok(
  $$select public.create_ai_pool_draft(
    'd7000007-0000-4000-8000-000000000007', 'b7222222-2222-4222-8222-222222222222', 0,
    pg_temp.recipe('Zero cap', repeat('7', 64)),
    (select lines from t_lines where name = 'clean'), '{}', '{}', '{}'
  )$$,
  'P0001',
  'ai pool draft needs an id, a creator and a positive cap',
  'a zero cap is rejected'
);

select throws_ok(
  $$select public.create_ai_pool_draft(
    'd7000007-0000-4000-8000-000000000007', 'b7222222-2222-4222-8222-222222222222', 1000,
    pg_temp.recipe('Bad reason', repeat('7', 64)),
    (select lines from t_lines where name = 'clean'), '{}', '{}', array['not_a_reason']
  )$$,
  '23514',
  null,
  'an unknown QA reason is rejected'
);

select is(
  public.create_ai_pool_draft(
    'd7000008-0000-4000-8000-000000000008',
    'a7111111-1111-4111-8111-111111111111',
    1000,
    pg_temp.recipe('Salt only', repeat('8', 64)),
    (select lines from t_lines where name = 'no_core'),
    '{}',
    '{}',
    '{}'
  ),
  'd7000008-0000-4000-8000-000000000008'::uuid,
  'a draft that cannot publish is stored'
);

-- Signals that must not promote: a non-creator cook, a creator open.
insert into public.user_recipe_interactions (user_id, recipe_id, event, client_event_id) values
  ('b7222222-2222-4222-8222-222222222222', 'd7000001-0000-4000-8000-000000000001', 'cooked', '17000000-0000-4000-8000-000000000001'),
  ('a7111111-1111-4111-8111-111111111111', 'd7000001-0000-4000-8000-000000000001', 'opened', '17000000-0000-4000-8000-000000000002'),
  ('a7111111-1111-4111-8111-111111111111', 'd7000002-0000-4000-8000-000000000002', 'cooked', '17000000-0000-4000-8000-000000000003'),
  ('b7222222-2222-4222-8222-222222222222', 'd7000004-0000-4000-8000-000000000004', 'cooked', '17000000-0000-4000-8000-000000000004'),
  ('a7111111-1111-4111-8111-111111111111', 'd7000008-0000-4000-8000-000000000008', 'cooked', '17000000-0000-4000-8000-000000000005');

select is(public.promote_ai_drafts(), 0, 'no draft has a qualifying creator signal yet');

select is(
  (select status::text from public.recipe_pool where id = 'd7000001-0000-4000-8000-000000000001'),
  'draft',
  'a non-creator cook and a creator open do not promote'
);

select is(
  (select status::text from public.recipe_pool where id = 'd7000002-0000-4000-8000-000000000002'),
  'private',
  'a private row never promotes'
);

select is(
  (select status::text from public.recipe_pool where id = 'd7000004-0000-4000-8000-000000000004'),
  'draft',
  'a QA-failed draft stays draft'
);

select results_eq(
  $$select status::text, status_reason from public.recipe_pool where id = 'd7000008-0000-4000-8000-000000000008'$$,
  $$values ('draft', 'promote_failed')$$,
  'a publish failure keeps the draft and marks it'
);

insert into public.user_recipe_interactions (user_id, recipe_id, event, client_event_id) values
  ('a7111111-1111-4111-8111-111111111111', 'd7000001-0000-4000-8000-000000000001', 'favorited', '17000000-0000-4000-8000-000000000006');

select is(public.promote_ai_drafts(), 1, 'a creator favorite promotes the clean draft');

select results_eq(
  $$select status::text, allergen_groups, core_slugs
    from public.recipe_pool where id = 'd7000001-0000-4000-8000-000000000001'$$,
  $$values ('probation', array['gluten', 'sesame'], array['spaghetti', 'tomato'])$$,
  'the promoted row is probation with the row extras and derived arrays'
);

select is(
  (select count(*)::int from public.recipe_pool_stats where recipe_id = 'd7000001-0000-4000-8000-000000000001'),
  1,
  'promotion creates the stats row'
);

select is(public.promote_ai_drafts(), 0, 'a second run promotes nothing and does not retry the failed draft');

select ok(
  not has_function_privilege('authenticated',
    'public.create_ai_pool_draft(uuid, uuid, int, jsonb, jsonb, text[], text[], text[])', 'execute'),
  'authenticated cannot create AI drafts'
);
select ok(
  not has_function_privilege('anon',
    'public.create_ai_pool_draft(uuid, uuid, int, jsonb, jsonb, text[], text[], text[])', 'execute'),
  'anon cannot create AI drafts'
);
select ok(
  has_function_privilege('service_role',
    'public.create_ai_pool_draft(uuid, uuid, int, jsonb, jsonb, text[], text[], text[])', 'execute'),
  'service_role can create AI drafts'
);
select ok(
  not has_function_privilege('authenticated', 'public.promote_ai_drafts()', 'execute'),
  'authenticated cannot promote'
);
select ok(
  not has_function_privilege('anon', 'public.promote_ai_drafts()', 'execute'),
  'anon cannot promote'
);
select ok(
  has_function_privilege('service_role', 'public.promote_ai_drafts()', 'execute'),
  'service_role can promote'
);
select ok(
  not has_table_privilege('authenticated', 'public.recipe_pool_qa', 'select'),
  'authenticated cannot read QA rows'
);
select ok(
  not has_table_privilege('anon', 'public.recipe_pool_qa', 'select'),
  'anon cannot read QA rows'
);

select results_eq(
  $$select schedule, command from cron.job where jobname = 'promote-ai-pool-drafts'$$,
  $$values ('5 * * * *'::text, 'select public.promote_ai_drafts()'::text)$$,
  'promote_ai_drafts runs hourly'
);

select * from finish();

rollback;
